import "server-only";

import type { Filter } from "mongodb";

import { ownerEmails } from "@/lib/admin/queries";
import { storeStage, summarizeSetup, type FunnelPeriod, type SetupFunnelSummary, type SetupStep, type StoreProgress, type StoreStage } from "@/lib/admin/setup-funnel-rules";
import { collections, type StoreDoc } from "@/lib/db/collections";
import { countedOrders } from "@/lib/payments/mode";

// The creator setup funnel and the "who is stuck where" list (D-162). Platform-wide data: call only
// behind requireAdmin("creators"); the filters are parsed by the page, never raw client input.

const DAY_MS = 24 * 60 * 60 * 1000;
/** Most stores one funnel reads; the list shows the first 200 of a step. */
const MAX_STORES = 5000;
const LIST_MAX = 200;

export type StuckRow = {
  id: string;
  name: string;
  slug: string;
  ownerEmail: string;
  createdAt: Date;
  stage: StoreStage;
  /** Dashboard last opened (D-162), else the last sign-in, else null. */
  lastActive: Date | null;
};

export type SetupFunnel = SetupFunnelSummary & { rows: StuckRow[]; rowsTotal: number };

const PROGRESS_FIELDS = { name: 1, slug: 1, ownerId: 1, createdAt: 1, profileSavedAt: 1, isPublished: 1, publishedAt: 1, stripeChargesEnabled: 1, "paypal.connectedAt": 1, lastActiveAt: 1 } as const;
type ProgressStore = Pick<StoreDoc, "_id" | "name" | "slug" | "ownerId" | "createdAt" | "profileSavedAt" | "isPublished" | "publishedAt" | "stripeChargesEnabled" | "lastActiveAt"> & { paypal?: { connectedAt?: Date } };

/** The earliest date per store from one grouped query. */
function earliest(rows: { _id: string; at: Date }[]): Map<string, Date> {
  return new Map(rows.map((row) => [row._id, row.at]));
}

/** What each store has done and when (D-162), for the funnel and the creator page. */
export async function storeProgress(storesIn: ProgressStore[]): Promise<Map<string, StoreProgress>> {
  const result = new Map<string, StoreProgress>();
  if (storesIn.length === 0) return result;
  const { products, orders, auditLogs, planPayments } = await collections();
  const ids = storesIn.map((store) => store._id);
  const [firstProduct, connected, firstSale, firstPlan] = await Promise.all([
    products.aggregate<{ _id: string; at: Date }>([{ $match: { storeId: { $in: ids }, deletedAt: { $in: [null] } } }, { $group: { _id: "$storeId", at: { $min: "$createdAt" } } }]).toArray(),
    auditLogs.aggregate<{ _id: string; at: Date }>([{ $match: { storeId: { $in: ids }, action: { $in: ["paypal.connected", "stripe.connected"] } } }, { $group: { _id: "$storeId", at: { $min: "$at" } } }]).toArray(),
    orders
      .aggregate<{ _id: string; at: Date }>([
        { $match: { storeId: { $in: ids }, status: { $in: ["paid", "refunded"] }, totalCents: { $gt: 0 }, provider: { $ne: "mock" }, bumpOf: { $in: [null] }, ...countedOrders() } },
        { $group: { _id: "$storeId", at: { $min: "$createdAt" } } },
      ])
      .toArray(),
    planPayments.aggregate<{ _id: string; at: Date }>([{ $match: { storeId: { $in: ids }, amountCents: { $gt: 0 } } }, { $group: { _id: "$storeId", at: { $min: "$paidAt" } } }]).toArray(),
  ]);
  const productAt = earliest(firstProduct);
  const connectedAt = earliest(connected);
  const saleAt = earliest(firstSale);
  const planAt = earliest(firstPlan);
  for (const store of storesIn) {
    const payAt = store.paypal?.connectedAt ?? connectedAt.get(store._id) ?? null;
    result.set(store._id, {
      createdAt: store.createdAt,
      details: { done: Boolean(store.profileSavedAt), at: store.profileSavedAt ?? null },
      product: { done: productAt.has(store._id), at: productAt.get(store._id) ?? null },
      payments: { done: Boolean(payAt) || store.stripeChargesEnabled === true, at: payAt },
      published: { done: Boolean(store.publishedAt) || store.isPublished, at: store.publishedAt ?? null },
      first_sale: { done: saleAt.has(store._id), at: saleAt.get(store._id) ?? null },
      paid_plan: { done: planAt.has(store._id), at: planAt.get(store._id) ?? null },
    });
  }
  return result;
}

/** Each owner's last sign-in, from the audit log. */
export async function lastSignIns(ownerIds: string[]): Promise<Map<string, Date>> {
  if (ownerIds.length === 0) return new Map();
  const { auditLogs } = await collections();
  const rows = await auditLogs.aggregate<{ _id: string; at: Date }>([{ $match: { actorId: { $in: ownerIds }, action: "auth.signed_in" } }, { $group: { _id: "$actorId", at: { $max: "$at" } } }]).toArray();
  return earliest(rows);
}

/** The later of two optional dates. */
export function laterOf(a: Date | null | undefined, b: Date | null | undefined): Date | null {
  if (!a) return b ?? null;
  if (!b) return a;
  return a > b ? a : b;
}

/**
 * The setup funnel for stores that signed up in the period, and the stores stuck at `step`
 * ("complete" = every step done), longest waiting first.
 */
export async function setupFunnel(period: FunnelPeriod, step: SetupStep | "complete" | null, now: Date = new Date()): Promise<SetupFunnel> {
  const { stores } = await collections();
  const filter: Filter<StoreDoc> = { deletedAt: { $exists: false }, ...(period === "all" ? {} : { createdAt: { $gte: new Date(now.getTime() - Number(period) * DAY_MS) } }) };
  const docs = (await stores.find(filter, { projection: PROGRESS_FIELDS }).sort({ createdAt: -1 }).limit(MAX_STORES).toArray()) as ProgressStore[];
  const progress = await storeProgress(docs);
  const staged = docs.map((doc) => {
    const p = progress.get(doc._id) as StoreProgress;
    return { doc, progress: p, stage: storeStage(p, now) };
  });
  const summary = summarizeSetup(staged);
  if (!step) return { ...summary, rows: [], rowsTotal: 0 };
  const matching = staged.filter((row) => (step === "complete" ? row.stage.stuckAt === null : row.stage.stuckAt === step)).sort((a, b) => b.stage.days - a.stage.days);
  const page = matching.slice(0, LIST_MAX);
  const owners = page.map((row) => row.doc.ownerId);
  const [emails, signIns] = await Promise.all([ownerEmails(owners), lastSignIns(owners)]);
  return {
    ...summary,
    rowsTotal: matching.length,
    rows: page.map(({ doc, stage }) => ({
      id: doc._id,
      name: doc.name,
      slug: doc.slug,
      ownerEmail: emails.get(doc.ownerId) ?? "",
      createdAt: doc.createdAt,
      stage,
      lastActive: laterOf(doc.lastActiveAt, signIns.get(doc.ownerId)),
    })),
  };
}
