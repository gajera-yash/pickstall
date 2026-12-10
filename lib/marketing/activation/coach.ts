import "server-only";

import { randomBytes, randomUUID } from "node:crypto";

import { ObjectId } from "mongodb";

import { SUPPORT_EMAIL } from "@/lib/config";
import { collections, type MktNudgeDoc, type StoreDoc } from "@/lib/db/collections";
import { getDb, isDuplicateKeyError } from "@/lib/db/mongo";
import { sendListEmails, usesTestSender } from "@/lib/email/send";
import { serverEnv } from "@/lib/env.server";
import { publicEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { renderNudgeEmail } from "@/lib/marketing/activation/email";
import {
  COACH_SENDER_NAME,
  coachSince,
  NUDGE_STEP_BUTTONS,
  NUDGE_STEP_PATHS,
  dueNudgeAround,
  stuckStep,
  type NudgeStep,
} from "@/lib/marketing/activation/rules";
import { configuredNudgeWriter, writeNudge, type NudgeWriter } from "@/lib/marketing/activation/writer";
import { launchStart } from "@/lib/landing/launch";
import { getGrowthSettings } from "@/lib/marketing/drafts";
import { STEP_FIELDS, storeSteps } from "@/lib/marketing/funnel";
import { firstNameOf } from "@/lib/marketing/growth-settings-rules";
import { unsubscribeHeaders } from "@/lib/broadcasts/rules";

// The activation coach (D-157). Platform-wide data: used only behind requireAdmin("growth") (the
// Activation screen and its actions), by the daily job, and by the "no more tips" link (by token).

const STOP_TOKEN = /^[A-Za-z0-9_-]{32}$/;

export function isStopToken(value: unknown): value is string {
  return typeof value === "string" && STOP_TOKEN.test(value);
}

function appOrigin(): string {
  return publicEnv.NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");
}

export async function getCoachAutoSend(): Promise<boolean> {
  const { mktSettings } = await collections();
  const doc = await mktSettings.findOne({ _id: "settings" }, { projection: { coachAutoSend: 1 } });
  return doc?.coachAutoSend === true;
}

export async function setCoachAutoSend(on: boolean, now: Date = new Date()): Promise<void> {
  const { mktSettings } = await collections();
  await mktSettings.updateOne(
    { _id: "settings" },
    { $set: { coachAutoSend: on, updatedAt: now }, $setOnInsert: { voiceExamples: [], dailyDraftLimit: 30, dailyContactTarget: 15 } },
    { upsert: true },
  );
}

type CoachStore = Pick<StoreDoc, "_id" | "name" | "slug" | "ownerId" | "createdAt" | "isPublished" | "publishedAt" | "coachOptOutAt" | "paypal" | "stripeChargesEnabled">;

export type CoachRow = {
  storeId: string;
  storeName: string;
  slug: string;
  createdAt: Date;
  step: NudgeStep;
  productCount: number;
  optedOut: boolean;
  nudges: MktNudgeDoc[];
  due: 1 | 2 | null;
};

/** Live products per store (archived ones do not count). */
async function productCounts(storeIds: string[]): Promise<Map<string, number>> {
  if (storeIds.length === 0) return new Map();
  const { products } = await collections();
  const rows = await products
    .aggregate<{ _id: string; count: number }>([{ $match: { storeId: { $in: storeIds }, status: { $ne: "archived" } } }, { $group: { _id: "$storeId", count: { $sum: 1 } } }])
    .toArray();
  return new Map(rows.map((row) => [row._id, row.count]));
}

/**
 * Stores created in the last 14 days that are not published, not deleted, with where each is stuck,
 * its nudges and which nudge is due now. Newest signups first.
 */
export async function coachRows(now: Date = new Date()): Promise<CoachRow[]> {
  const { stores, mktNudges } = await collections();
  // Early signups stay in view until 14 days after launch (D-160).
  const since = coachSince(now, launchStart());
  const list = (await stores
    .find(
      { createdAt: { $gte: since, $lte: now }, isPublished: false, publishedAt: { $exists: false }, deletedAt: { $exists: false } },
      { projection: { ...STEP_FIELDS, name: 1, slug: 1, ownerId: 1, createdAt: 1, coachOptOutAt: 1 } },
    )
    .sort({ createdAt: -1 })
    .limit(500)
    .toArray()) as CoachStore[];
  if (list.length === 0) return [];
  const ids = list.map((store) => store._id);
  const [steps, counts, nudges] = await Promise.all([storeSteps(list), productCounts(ids), mktNudges.find({ storeId: { $in: ids } }).sort({ number: 1 }).toArray()]);
  const rows: CoachRow[] = [];
  for (const store of list) {
    const progress = steps.get(store._id);
    const productCount = counts.get(store._id) ?? 0;
    const step = stuckStep({ productCount, paymentConnected: progress?.paymentConnected ?? false, published: progress?.published ?? false });
    if (!step) continue;
    const own = nudges.filter((nudge) => nudge.storeId === store._id);
    const optedOut = Boolean(store.coachOptOutAt);
    rows.push({
      storeId: store._id,
      storeName: store.name,
      slug: store.slug,
      createdAt: store.createdAt,
      step,
      productCount,
      optedOut,
      nudges: own,
      due: optedOut ? null : dueNudgeAround({ createdAt: store.createdAt, step, history: own.map((nudge) => ({ number: nudge.number, status: nudge.status, sentAt: nudge.sentAt ?? null })), now, launchStart: launchStart() }),
    });
  }
  return rows;
}

/** Better Auth ids may be ObjectIds in MongoDB; stores keep them as strings. */
function userIdValue(id: string): ObjectId | string {
  return ObjectId.isValid(id) && id.length === 24 ? new ObjectId(id) : id;
}

/** The owner's email and first name, read from Better Auth's user collection (read only, never kept). */
async function ownerContact(ownerId: string): Promise<{ email: string | null; firstName: string | null }> {
  const db = await getDb();
  const user = await db.collection<{ _id: ObjectId | string; email?: unknown; name?: unknown }>("user").findOne({ _id: userIdValue(ownerId) }, { projection: { email: 1, name: 1 } });
  return { email: typeof user?.email === "string" && user.email.includes("@") ? user.email : null, firstName: firstNameOf(typeof user?.name === "string" ? user.name : null) };
}

export type WriteDueResult = { drafted: number; sent: number; failed: number };

/**
 * Writes a draft for every store whose nudge is due. With auto-send on, sends each new draft at once.
 * A unique index (store + number) means a rerun or a race never makes a second nudge.
 */
export async function writeDueNudges(now: Date = new Date(), writer: NudgeWriter = configuredNudgeWriter(), options: { send?: boolean } = {}): Promise<WriteDueResult> {
  const { mktNudges } = await collections();
  const [rows, growth, autoSend] = await Promise.all([coachRows(now), getGrowthSettings(), getCoachAutoSend()]);
  const result: WriteDueResult = { drafted: 0, sent: 0, failed: 0 };
  for (const row of rows) {
    if (!row.due) continue;
    const store = await ownerOf(row.storeId);
    if (!store) continue;
    const contact = await ownerContact(store.ownerId);
    const written = await writeNudge({ step: row.step, number: row.due, firstName: contact.firstName, storeName: row.storeName, productCount: row.productCount, voiceExamples: growth.voiceExamples }, writer);
    const nudge: MktNudgeDoc = {
      _id: randomUUID(),
      storeId: row.storeId,
      number: row.due,
      step: row.step,
      subject: written.subject,
      body: written.body,
      writer: written.writer,
      model: written.model,
      note: written.note,
      status: "draft",
      stopToken: randomBytes(24).toString("base64url"),
      createdAt: now,
      updatedAt: now,
    };
    try {
      await mktNudges.insertOne(nudge);
      result.drafted += 1;
    } catch (error) {
      if (isDuplicateKeyError(error)) continue;
      throw error;
    }
    if (autoSend && options.send !== false) {
      const sent = await sendNudge(nudge._id, "system:auto", now);
      if (sent.ok) result.sent += 1;
      else result.failed += 1;
    }
  }
  return result;
}

async function ownerOf(storeId: string): Promise<Pick<StoreDoc, "_id" | "ownerId"> | null> {
  const { stores } = await collections();
  return stores.findOne({ _id: storeId }, { projection: { _id: 1, ownerId: 1 } });
}

export type SendResult = { ok: true } | { ok: false; reason: "not_found" | "not_draft" | "store_moved_on" | "no_email" | "sender_not_ready" | "failed" };

/**
 * Sends one draft nudge. Checks again first: a store that was published, deleted or opted out in the
 * meantime gets its draft skipped instead. The draft is claimed as sent before the email goes (so two
 * clicks send once) and goes back to draft if Resend refuses it.
 */
export async function sendNudge(nudgeId: string, actor: string, now: Date = new Date()): Promise<SendResult> {
  const { mktNudges, stores } = await collections();
  const nudge = await mktNudges.findOne({ _id: nudgeId });
  if (!nudge) return { ok: false, reason: "not_found" };
  if (nudge.status !== "draft") return { ok: false, reason: "not_draft" };
  if (process.env.NODE_ENV === "production" && usesTestSender(serverEnv.EMAIL_FROM)) return { ok: false, reason: "sender_not_ready" };

  const store = await stores.findOne({ _id: nudge.storeId }, { projection: { ownerId: 1, isPublished: 1, publishedAt: 1, deletedAt: 1, coachOptOutAt: 1 } });
  if (!store || store.deletedAt || store.isPublished || store.publishedAt || store.coachOptOutAt) {
    await mktNudges.updateOne({ _id: nudge._id, status: "draft" }, { $set: { status: "skipped", note: "Not sent: the store was published, deleted or asked for no more tips.", updatedAt: now } });
    return { ok: false, reason: "store_moved_on" };
  }
  const contact = await ownerContact(store.ownerId);
  if (!contact.email) return { ok: false, reason: "no_email" };

  const claimed = await mktNudges.findOneAndUpdate({ _id: nudge._id, status: "draft" }, { $set: { status: "sent", sentAt: now, sentBy: actor, updatedAt: now } }, { projection: { _id: 1 } });
  if (!claimed) return { ok: false, reason: "not_draft" };

  const origin = appOrigin();
  const email = renderNudgeEmail({
    subject: nudge.subject,
    body: nudge.body,
    buttonLabel: NUDGE_STEP_BUTTONS[nudge.step],
    buttonUrl: `${origin}${NUDGE_STEP_PATHS[nudge.step]}`,
    stopUrl: `${origin}/coach/stop/${nudge.stopToken}`,
  });
  try {
    await sendListEmails(
      [{ to: contact.email, ...email, fromName: COACH_SENDER_NAME, replyTo: SUPPORT_EMAIL, headers: unsubscribeHeaders(`${origin}/api/coach/stop/${nudge.stopToken}`), tags: [{ name: "kind", value: "nudge" }] }],
      `nudge-${nudge._id}`,
    );
    return { ok: true };
  } catch (error) {
    await mktNudges.updateOne({ _id: nudge._id, status: "sent" }, { $set: { status: "draft", updatedAt: new Date() }, $unset: { sentAt: "", sentBy: "" } });
    logger.error("marketing.nudge_send_failed", { name: error instanceof Error ? error.name : undefined });
    return { ok: false, reason: "failed" };
  }
}

/** Saves the founder's edit (already checked). Only drafts change. */
export async function updateNudge(nudgeId: string, fields: { subject: string; body: string }, now: Date = new Date()): Promise<boolean> {
  const { mktNudges } = await collections();
  const result = await mktNudges.updateOne({ _id: nudgeId, status: "draft" }, { $set: { ...fields, updatedAt: now } });
  return result.matchedCount === 1;
}

/** Skips a draft: it is never sent, and no second nudge follows it. */
export async function skipNudge(nudgeId: string, now: Date = new Date()): Promise<boolean> {
  const { mktNudges } = await collections();
  const result = await mktNudges.updateOne({ _id: nudgeId, status: "draft" }, { $set: { status: "skipped", updatedAt: now } });
  return result.modifiedCount === 1;
}

/** Stops nudges for a store from the admin (for the founder's own test stores, for example). */
export async function stopCoachForStore(storeId: string, now: Date = new Date()): Promise<boolean> {
  const { stores, mktNudges } = await collections();
  const result = await stores.updateOne({ _id: storeId, coachOptOutAt: { $exists: false } }, { $set: { coachOptOutAt: now } });
  await mktNudges.updateMany({ storeId, status: "draft" }, { $set: { status: "skipped", updatedAt: now } });
  return result.matchedCount === 1;
}

/** The store name of a "no more tips" link and whether it already stopped, or null for an unknown link. */
export async function findStopLink(token: string): Promise<{ storeName: string; stopped: boolean } | null> {
  if (!isStopToken(token)) return null;
  const { mktNudges, stores } = await collections();
  const nudge = await mktNudges.findOne({ stopToken: token }, { projection: { storeId: 1 } });
  if (!nudge) return null;
  const store = await stores.findOne({ _id: nudge.storeId }, { projection: { name: 1, coachOptOutAt: 1 } });
  if (!store) return null;
  return { storeName: store.name, stopped: Boolean(store.coachOptOutAt) };
}

/** The "no more tips" link: no more nudges for that store. Idempotent; false for an unknown link. */
export async function stopByToken(token: string, now: Date = new Date()): Promise<boolean> {
  if (!isStopToken(token)) return false;
  const { mktNudges } = await collections();
  const nudge = await mktNudges.findOne({ stopToken: token }, { projection: { storeId: 1 } });
  if (!nudge) return false;
  await stopCoachForStore(nudge.storeId, now);
  return true;
}

export type NudgeStats = { sent: number; publishedAfter: number };

/** For the daily report: nudges sent in the window, and stores published in it after a nudge was sent. */
export async function nudgeStats(range: { $gte: Date; $lt: Date }): Promise<NudgeStats> {
  const { mktNudges, stores } = await collections();
  const [sent, published] = await Promise.all([
    mktNudges.countDocuments({ status: "sent", sentAt: range }),
    stores.find({ publishedAt: range }, { projection: { _id: 1, publishedAt: 1 } }).limit(5_000).toArray(),
  ]);
  if (published.length === 0) return { sent, publishedAfter: 0 };
  const nudged = await mktNudges.find({ status: "sent", storeId: { $in: published.map((store) => store._id) } }, { projection: { storeId: 1, sentAt: 1 } }).toArray();
  const publishedAfter = published.filter((store) => nudged.some((nudge) => nudge.storeId === store._id && nudge.sentAt && store.publishedAt && nudge.sentAt < store.publishedAt)).length;
  return { sent, publishedAfter };
}
