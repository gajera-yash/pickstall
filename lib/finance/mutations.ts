import "server-only";

import { randomUUID } from "node:crypto";

import { collections } from "@/lib/db/collections";
import type { FinanceEntryValues } from "@/lib/finance/entry";

// Writing the admin money tracker (D-154). Platform admins only: callers check requireAdmin()
// first and pass the values through parseFinanceEntry(). `actor` is the admin's id (kept on the
// entry and in the audit log).

/** Saves a new entry and returns its id. */
export async function insertFinanceEntry(values: FinanceEntryValues, actor: string, now: Date = new Date()): Promise<string> {
  const { financeEntries } = await collections();
  const id = randomUUID();
  await financeEntries.insertOne({ ...values, _id: id, createdBy: actor, createdAt: now, updatedBy: actor, updatedAt: now });
  return id;
}

/** Replaces a live entry's values. False when it does not exist or was deleted. */
export async function updateFinanceEntry(id: string, values: FinanceEntryValues, actor: string, now: Date = new Date()): Promise<boolean> {
  const { financeEntries } = await collections();
  const result = await financeEntries.updateOne({ _id: id, deletedAt: { $exists: false } }, { $set: { ...values, updatedBy: actor, updatedAt: now } });
  return result.matchedCount === 1;
}

/**
 * Deletes (keeps it, marked deleted) or restores an entry. Returns the entry's kind and amount for
 * the audit log, or null when there was nothing to change.
 */
export async function setFinanceEntryDeleted(id: string, deleted: boolean, actor: string, now: Date = new Date()): Promise<Pick<FinanceEntryValues, "kind" | "amountCents"> | null> {
  const { financeEntries } = await collections();
  const doc = deleted
    ? await financeEntries.findOneAndUpdate({ _id: id, deletedAt: { $exists: false } }, { $set: { deletedAt: now, deletedBy: actor, updatedBy: actor, updatedAt: now } }, { projection: { kind: 1, amountCents: 1 } })
    : await financeEntries.findOneAndUpdate({ _id: id, deletedAt: { $exists: true } }, { $unset: { deletedAt: "", deletedBy: "" }, $set: { updatedBy: actor, updatedAt: now } }, { projection: { kind: 1, amountCents: 1 } });
  return doc ? { kind: doc.kind, amountCents: doc.amountCents } : null;
}
