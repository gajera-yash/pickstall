// The founding spot rules for the scripts (D-143). The app has the same ones in TypeScript:
// lib/plans/access.ts, lib/plans/founding.ts and grantFounding in lib/admin/mutations.ts. Change both;
// tests/integration/founding-spots.test.ts runs both on a real MongoDB.

export const FOUNDING_SPOTS = 10; // Keep in sync with lib/config.ts.
export const SPOT_INDEX = "stores_founding_spot_unique"; // Keep in sync with lib/db/mongo.ts.

/** Used spots, deleted stores and ended free periods included; `unnumbered` stores still need a number. */
export async function foundingUse(stores) {
  const docs = await stores.find({ $or: [{ foundingSpot: { $gte: 1 } }, { planTier: "founding" }] }, { projection: { foundingSpot: 1 } }).toArray();
  const taken = docs.flatMap((doc) => (typeof doc.foundingSpot === "number" ? [doc.foundingSpot] : []));
  return { taken, unnumbered: docs.length - taken.length };
}

/** The lowest free spot, with the highest numbers kept for the stores without one; null when full. */
export function nextSpot({ taken, unnumbered }) {
  if (taken.length + unnumbered >= FOUNDING_SPOTS) return null;
  for (let spot = 1; spot <= FOUNDING_SPOTS - unnumbered; spot += 1) if (!taken.includes(spot)) return spot;
  return null;
}

function isTaken(error) {
  return error?.code === 11000 && Boolean(error.keyPattern && "foundingSpot" in error.keyPattern);
}

/** True when the unique index that protects the spots exists. Without it nothing may be numbered. */
export async function hasSpotIndex(stores) {
  const indexes = await stores.indexes().catch(() => []);
  return indexes.some((index) => index.name === SPOT_INDEX && index.unique === true);
}

/** Grants founding, like grantFounding in the app: "granted", "full", "changed" or "no_index". */
export async function grantSpot(stores, storeId, until, now) {
  const active = { _id: storeId, deletedAt: { $exists: false } };
  const changeDate = async () => {
    const store = await stores.findOne({ ...active, planTier: "founding" }, { projection: { trialEndsAt: 1, foundingEndsAt: 1 } });
    if (!store) return false;
    const trialEnd = store.trialEndsAt?.getTime();
    const moveTrial = trialEnd !== undefined && trialEnd === store.foundingEndsAt?.getTime() && trialEnd > until.getTime();
    await stores.updateOne(active, { $set: { foundingEndsAt: until, ...(moveTrial ? { trialEndsAt: until } : {}), updatedAt: now } });
    return true;
  };
  if (await changeDate()) return "granted";
  if (!(await hasSpotIndex(stores))) return "no_index";

  for (let attempt = 0; attempt < FOUNDING_SPOTS; attempt += 1) {
    const foundingSpot = nextSpot(await foundingUse(stores));
    if (foundingSpot === null) break;
    try {
      const result = await stores.updateOne(
        { ...active, planTier: { $ne: "founding" }, foundingSpot: { $exists: false } },
        { $set: { planTier: "founding", foundingSpot, foundingEndsAt: until, updatedAt: now } },
      );
      if (result.matchedCount === 1) return "granted";
      return (await changeDate()) ? "granted" : "changed";
    } catch (error) {
      if (!isTaken(error)) throw error;
    }
  }
  return (await changeDate()) ? "granted" : "full";
}

/**
 * Gives each older founding store without a number one of the free spots, oldest store first. Never
 * changes a number, a date or a plan, so it is safe to run again. Writes nothing when there are more
 * founding stores than spots, or when the unique index is missing.
 */
export async function numberOldStores(stores, { apply }) {
  const use = await foundingUse(stores);
  const total = use.taken.length + use.unnumbered;
  const old = await stores
    .find({ planTier: "founding", foundingSpot: { $exists: false } }, { projection: { slug: 1, deletedAt: 1 } })
    .sort({ createdAt: 1, _id: 1 })
    .toArray();
  const free = Array.from({ length: FOUNDING_SPOTS }, (_, index) => index + 1).filter((spot) => !use.taken.includes(spot));
  const base = { total, waiting: old.length, plan: [], written: 0 };
  if (total > FOUNDING_SPOTS || old.length > free.length) return { ...base, status: "too_many" };

  // The highest free numbers: signups only take the ones below them, so the two never compete.
  const spots = free.slice(free.length - old.length);
  const plan = old.map((store, index) => ({ _id: store._id, name: store.deletedAt ? "deleted store" : `@${store.slug}`, spot: spots[index] }));
  if (!(await hasSpotIndex(stores))) return { ...base, plan, status: "no_index" };
  if (!apply) return { ...base, plan, status: "checked" };

  let written = 0;
  for (const { _id, spot } of plan) {
    try {
      const result = await stores.updateOne({ _id, planTier: "founding", foundingSpot: { $exists: false } }, { $set: { foundingSpot: spot } });
      written += result.modifiedCount;
    } catch (error) {
      if (!isTaken(error)) throw error;
      return { ...base, plan, written, status: "conflict" };
    }
  }
  return { ...base, plan, written, status: "applied" };
}
