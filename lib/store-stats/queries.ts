import "server-only";

import { collections } from "@/lib/db/collections";
import { lastUtcDays, type StoreStats } from "@/lib/store-stats/rules";

/**
 * A store's activity over the last `days` UTC days, today included (D-144). `storeId` must be the
 * session owner's store (requireCreator), so a creator only ever sees their own totals.
 */
export async function storeActivity(storeId: string, days: number, now: Date = new Date()): Promise<StoreStats> {
  const { storeDailyStats } = await collections();
  const docs = await storeDailyStats.find({ _id: { $in: lastUtcDays(days, now).map((day) => `${storeId}:${day}`) }, storeId }).toArray();
  const total = (field: keyof StoreStats) => docs.reduce((sum, doc) => sum + (doc[field] ?? 0), 0);
  return { storeViews: total("storeViews"), productViews: total("productViews"), buyClicks: total("buyClicks") };
}
