import "server-only";

import { randomUUID } from "node:crypto";

import { collections, type SupportMessageDoc, type SupportThreadDoc } from "@/lib/db/collections";
import { SUPPORT_STATUSES, subjectFrom, threadStamp, type InboxFilter, type SupportStatus } from "@/lib/support/rules";

// Support chats (D-163). Creator functions take the store id from the verified session and filter
// every read and write by it (MongoDB has no row-level security). Team functions read across stores
// and are called only behind requireAdmin("support").

const CREATOR_LIST_MAX = 30;
const INBOX_MAX = 100;
const MESSAGES_MAX = 200;

export type ThreadSummary = Pick<SupportThreadDoc, "subject" | "status" | "lastFrom" | "creatorUnread" | "lastMessageAt" | "createdAt"> & { id: string };
export type ChatMessage = { id: string; from: SupportMessageDoc["from"]; body: string; createdAt: Date };
export type CreatorThread = ThreadSummary & { messages: ChatMessage[] };

const SUMMARY = { subject: 1, status: 1, lastFrom: 1, creatorUnread: 1, lastMessageAt: 1, createdAt: 1 } as const;

function summaryOf(doc: Pick<SupportThreadDoc, "_id" | keyof typeof SUMMARY>): ThreadSummary {
  return { id: doc._id, subject: doc.subject, status: doc.status, lastFrom: doc.lastFrom, creatorUnread: doc.creatorUnread, lastMessageAt: doc.lastMessageAt, createdAt: doc.createdAt };
}

async function messagesOf(threadId: string): Promise<ChatMessage[]> {
  const { supportMessages } = await collections();
  const rows = await supportMessages.find({ threadId }, { projection: { from: 1, body: 1, createdAt: 1 } }).sort({ createdAt: 1 }).limit(MESSAGES_MAX).toArray();
  return rows.map((row) => ({ id: row._id, from: row.from, body: row.body, createdAt: row.createdAt }));
}

// ---- Creator side (store id from the session) ----

export async function listCreatorThreads(storeId: string): Promise<ThreadSummary[]> {
  const { supportThreads } = await collections();
  const rows = await supportThreads.find({ storeId }, { projection: SUMMARY }).sort({ lastMessageAt: -1 }).limit(CREATOR_LIST_MAX).toArray();
  return rows.map(summaryOf);
}

/** One of this store's chats with its messages, or null (another store's chat is never returned). */
export async function creatorThread(storeId: string, threadId: string): Promise<CreatorThread | null> {
  const { supportThreads } = await collections();
  const doc = await supportThreads.findOne({ _id: threadId, storeId }, { projection: SUMMARY });
  if (!doc) return null;
  return { ...summaryOf(doc), messages: await messagesOf(threadId) };
}

export async function creatorUnreadTotal(storeId: string): Promise<number> {
  const { supportThreads } = await collections();
  const [row] = await supportThreads.aggregate<{ total: number }>([{ $match: { storeId, creatorUnread: { $gt: 0 } } }, { $group: { _id: null, total: { $sum: "$creatorUnread" } } }]).toArray();
  return row?.total ?? 0;
}

export async function createThread(input: { storeId: string; ownerId: string; body: string; aiAnswer: string | null; pagePath: string | null }, now: Date = new Date()): Promise<string> {
  const { supportThreads, supportMessages } = await collections();
  const threadId = randomUUID();
  await supportThreads.insertOne({
    _id: threadId,
    storeId: input.storeId,
    ownerId: input.ownerId,
    subject: subjectFrom(input.body),
    status: "open",
    aiAnswer: input.aiAnswer,
    pagePath: input.pagePath,
    lastFrom: "creator",
    creatorUnread: 0,
    teamUnread: 1,
    createdAt: now,
    lastMessageAt: now,
  });
  await supportMessages.insertOne({ _id: randomUUID(), threadId, storeId: input.storeId, from: "creator", adminId: null, body: input.body, createdAt: now });
  return threadId;
}

/** Adds the creator's message to their own chat; a closed or answered chat goes back to the team. */
export async function addCreatorMessage(storeId: string, threadId: string, body: string, now: Date = new Date()): Promise<boolean> {
  const { supportThreads, supportMessages } = await collections();
  const updated = await supportThreads.updateOne(
    { _id: threadId, storeId },
    { $set: { status: "open", lastFrom: "creator", lastMessageAt: now, creatorUnread: 0 }, $inc: { teamUnread: 1 } },
  );
  if (updated.matchedCount === 0) return false;
  await supportMessages.insertOne({ _id: randomUUID(), threadId, storeId, from: "creator", adminId: null, body, createdAt: now });
  return true;
}

export async function markCreatorRead(storeId: string, threadId: string): Promise<void> {
  const { supportThreads } = await collections();
  await supportThreads.updateOne({ _id: threadId, storeId, creatorUnread: { $gt: 0 } }, { $set: { creatorUnread: 0 } });
}

// ---- Team side (behind requireAdmin("support")) ----

export type InboxRow = ThreadSummary & { teamUnread: number; storeId: string; storeName: string; storeSlug: string };
export type Inbox = { rows: InboxRow[]; counts: Record<SupportStatus, number> };

export async function adminInbox(filter: InboxFilter): Promise<Inbox> {
  const { supportThreads, stores } = await collections();
  const [docs, grouped] = await Promise.all([
    supportThreads
      .find(filter === "all" ? {} : { status: filter }, { projection: { ...SUMMARY, storeId: 1, teamUnread: 1 } })
      .sort({ lastMessageAt: filter === "open" ? 1 : -1 })
      .limit(INBOX_MAX)
      .toArray(),
    supportThreads.aggregate<{ _id: SupportStatus; count: number }>([{ $group: { _id: "$status", count: { $sum: 1 } } }]).toArray(),
  ]);
  const storeIds = [...new Set(docs.map((doc) => doc.storeId))];
  const names = new Map((await stores.find({ _id: { $in: storeIds } }, { projection: { name: 1, slug: 1 } }).toArray()).map((store) => [store._id, store]));
  const counts = Object.fromEntries(SUPPORT_STATUSES.map((status) => [status, 0])) as Record<SupportStatus, number>;
  for (const row of grouped) if (row._id in counts) counts[row._id] = row.count;
  return {
    counts,
    rows: docs.map((doc) => ({ ...summaryOf(doc), teamUnread: doc.teamUnread, storeId: doc.storeId, storeName: names.get(doc.storeId)?.name ?? "Deleted store", storeSlug: names.get(doc.storeId)?.slug ?? "" })),
  };
}

export type AdminThread = ThreadSummary & Pick<SupportThreadDoc, "storeId" | "ownerId" | "aiAnswer" | "pagePath" | "teamUnread"> & { messages: ChatMessage[] };

export async function adminThread(threadId: string): Promise<AdminThread | null> {
  const { supportThreads } = await collections();
  const doc = await supportThreads.findOne({ _id: threadId });
  if (!doc) return null;
  return { ...summaryOf(doc), storeId: doc.storeId, ownerId: doc.ownerId, aiAnswer: doc.aiAnswer, pagePath: doc.pagePath, teamUnread: doc.teamUnread, messages: await messagesOf(threadId) };
}

/** Chats that wait for the team: the count in the admin menu. */
export async function teamOpenCount(): Promise<number> {
  const { supportThreads } = await collections();
  return supportThreads.countDocuments({ status: "open" });
}

export async function markTeamRead(threadId: string): Promise<void> {
  const { supportThreads } = await collections();
  await supportThreads.updateOne({ _id: threadId, teamUnread: { $gt: 0 } }, { $set: { teamUnread: 0 } });
}

/** The team's reply; returns the chat's store and owner for the notification, or null if it is gone. */
export async function addTeamReply(threadId: string, adminId: string, body: string, close: boolean, now: Date = new Date()): Promise<(Pick<SupportThreadDoc, "storeId" | "ownerId" | "subject"> & { messageId: string }) | null> {
  const { supportThreads, supportMessages } = await collections();
  const thread = await supportThreads.findOneAndUpdate(
    { _id: threadId },
    { $set: { status: close ? "closed" : "answered", lastFrom: "team", lastMessageAt: now, teamUnread: 0 }, $inc: { creatorUnread: 1 } },
    { projection: { storeId: 1, ownerId: 1, subject: 1 } },
  );
  if (!thread) return null;
  const messageId = randomUUID();
  await supportMessages.insertOne({ _id: messageId, threadId, storeId: thread.storeId, from: "team", adminId, body, createdAt: now });
  return { storeId: thread.storeId, ownerId: thread.ownerId, subject: thread.subject, messageId };
}

export async function setThreadStatus(threadId: string, status: SupportStatus): Promise<boolean> {
  const { supportThreads } = await collections();
  return (await supportThreads.updateOne({ _id: threadId }, { $set: { status } })).matchedCount > 0;
}

// ---- Light "anything new?" checks for the live chat (D-163) ----
// One indexed read each, so the chat can ask every few seconds and load messages only on a change.

/** A stamp that changes when this store's chat gets a message or changes state; null if not theirs. */
export async function creatorThreadStamp(storeId: string, threadId: string): Promise<string | null> {
  const { supportThreads } = await collections();
  const doc = await supportThreads.findOne({ _id: threadId, storeId }, { projection: { lastMessageAt: 1, status: 1 } });
  return doc ? threadStamp(doc) : null;
}

export async function teamThreadStamp(threadId: string): Promise<string | null> {
  const { supportThreads } = await collections();
  const doc = await supportThreads.findOne({ _id: threadId }, { projection: { lastMessageAt: 1, status: 1 } });
  return doc ? threadStamp(doc) : null;
}

/** Changes when any chat gets a message or changes state: the inbox reloads on a change. */
export async function teamInboxStamp(): Promise<string> {
  const { supportThreads } = await collections();
  const [latest, open] = await Promise.all([supportThreads.find({}, { projection: { lastMessageAt: 1 } }).sort({ lastMessageAt: -1 }).limit(1).next(), supportThreads.countDocuments({ status: "open" })]);
  return `${latest?.lastMessageAt.getTime() ?? 0}:${open}`;
}
