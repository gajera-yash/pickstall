import "server-only";

import { collections, type FinanceEntryDoc } from "@/lib/db/collections";
import type { FinanceEntry, FinanceEntryValues } from "@/lib/finance/entry";

// Reading the admin money tracker (D-154). Platform admins only: callers check requireAdmin() /
// currentAdmin() first. The books are small (a few entries a day), so pages load every live entry
// once and do the math in memory (lib/finance/summary.ts).

/** The most entries one page load reads; years of a two-person business fit far below it. */
export const FINANCE_ENTRIES_MAX = 20_000;

const PROJECTION = { createdAt: 0, updatedBy: 0, deletedBy: 0 } as const;

function toEntry(doc: Omit<FinanceEntryDoc, "createdAt" | "updatedBy" | "deletedBy">): FinanceEntry {
  const values: FinanceEntryValues = {
    kind: doc.kind,
    day: doc.day,
    amountCents: doc.amountCents,
    original: doc.original ?? null,
    category: doc.category ?? null,
    party: doc.party,
    toParty: doc.toParty ?? null,
    counterparty: doc.counterparty ?? "",
    description: doc.description ?? "",
    method: doc.method,
    reference: doc.reference ?? "",
  };
  return { ...values, id: doc._id, createdBy: doc.createdBy, updatedAt: doc.updatedAt, deletedAt: doc.deletedAt ?? null };
}

/** Every live (not deleted) entry, newest day first. */
export async function liveFinanceEntries(): Promise<FinanceEntry[]> {
  const { financeEntries } = await collections();
  const docs = await financeEntries
    .find({ deletedAt: { $exists: false } }, { projection: PROJECTION })
    .sort({ day: -1, createdAt: -1 })
    .limit(FINANCE_ENTRIES_MAX)
    .toArray();
  return docs.map(toEntry);
}

/** Deleted entries, most recently deleted first, so one can be restored. */
export async function deletedFinanceEntries(limit = 200): Promise<FinanceEntry[]> {
  const { financeEntries } = await collections();
  const docs = await financeEntries
    .find({ deletedAt: { $exists: true } }, { projection: PROJECTION })
    .sort({ deletedAt: -1 })
    .limit(limit)
    .toArray();
  return docs.map(toEntry);
}
