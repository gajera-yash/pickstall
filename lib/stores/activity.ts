import "server-only";

import { collections } from "@/lib/db/collections";

/** How often a creator's "last active" time is written: at most once an hour (D-162). */
export const ACTIVE_STAMP_MS = 60 * 60 * 1000;

/** True when the store's last-active stamp is missing or older than an hour. */
export function activeStampDue(lastActiveAt: Date | null, now: Date): boolean {
  return lastActiveAt === null || now.getTime() - lastActiveAt.getTime() >= ACTIVE_STAMP_MS;
}

/**
 * Stamps when the creator last opened their dashboard (D-162). `storeId` comes from requireCreator.
 * The filter repeats the hour check, so two tabs opening at once write it only once.
 */
export async function markStoreActive(storeId: string, lastActiveAt: Date | null, now: Date = new Date()): Promise<void> {
  if (!activeStampDue(lastActiveAt, now)) return;
  const { stores } = await collections();
  const stale = new Date(now.getTime() - ACTIVE_STAMP_MS);
  await stores.updateOne({ _id: storeId, $or: [{ lastActiveAt: { $exists: false } }, { lastActiveAt: { $lt: stale } }] }, { $set: { lastActiveAt: now } });
}
