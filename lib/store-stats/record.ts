import "server-only";

import { STORE_STATS_IP_LIMIT, STORE_STATS_KEEP_DAYS, STORE_STATS_STORE_LIMIT } from "@/lib/config";
import { collections } from "@/lib/db/collections";
import { isDuplicateKeyError } from "@/lib/db/mongo";
import { can, storeAccess } from "@/lib/plans/access";
import { rateLimitKey, takeRateLimit } from "@/lib/rate-limit";
import { isBot, STAT_FIELD, utcDay, type StoreStatInput } from "@/lib/store-stats/rules";

// Adds one to a live store's total for today (D-144). Nothing about the visitor is saved: the hashed
// IP is only a short-lived rate-limit key, and the signed-in user is only compared with the owner.

export type StatVisitor = {
  /** From getClientIpHash. Null means the limit cannot be checked, so nothing is counted. */
  ipHash: string | null;
  userAgent: string | null;
  /** Read only for a live store within the limits. */
  userId: () => Promise<string | null>;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** True when it was counted. The caller must answer the same either way, so nobody learns about a store. */
export async function recordStoreStat(input: StoreStatInput, visitor: StatVisitor, now: Date = new Date()): Promise<boolean> {
  if (isBot(visitor.userAgent) || !visitor.ipHash) return false;
  const { max, windowMinutes } = STORE_STATS_IP_LIMIT;
  if (!(await takeRateLimit(rateLimitKey("store-stats:ip", visitor.ipHash), max, windowMinutes))) return false;

  const { stores, products, storeDailyStats } = await collections();
  // The same stores buyers can see: published, not suspended, not deleted, and open (not paused).
  const store = await stores.findOne(
    { slug: input.store, isPublished: true, deletedAt: { $exists: false } },
    { projection: { ownerId: 1, planTier: 1, suspendedAt: 1, trialEndsAt: 1, foundingEndsAt: 1, billing: 1 } },
  );
  if (!store || !can(storeAccess(store, now), "sell")) return false;
  if ("product" in input && (await products.countDocuments({ storeId: store._id, slug: input.product, status: "published" }, { limit: 1 })) !== 1) return false;
  if ((await visitor.userId()) === store.ownerId) return false;
  // Last, so that only real activity uses up the store's limit.
  if (!(await takeRateLimit(rateLimitKey("store-stats:store", store._id), STORE_STATS_STORE_LIMIT.max, STORE_STATS_STORE_LIMIT.windowMinutes))) return false;

  const day = utcDay(now);
  const expiresAt = new Date(Date.parse(day) + STORE_STATS_KEEP_DAYS * DAY_MS);
  const add = () => storeDailyStats.updateOne({ _id: `${store._id}:${day}` }, { $inc: { [STAT_FIELD[input.event]]: 1 }, $setOnInsert: { storeId: store._id, day, expiresAt } }, { upsert: true });
  try {
    await add();
  } catch (error) {
    // Two first views of the day at the same moment: one insert won, this one becomes an update.
    if (!isDuplicateKeyError(error)) throw error;
    await add();
  }
  return true;
}
