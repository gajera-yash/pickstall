import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { connection } from "next/server";

import { FOUNDING_SPOTS } from "@/lib/config";
import { collections } from "@/lib/db/collections";
import { isDuplicateKeyError } from "@/lib/db/mongo";
import { CLOSED_FOUNDING_STATUS, foundingStatusFrom, nextFoundingSpot, type FoundingStatus, type FoundingUse } from "@/lib/plans/access";

// The founding spots (D-143): FOUNDING_SPOTS in total, for signups and admin grants together. A store
// keeps its spot number for good, and the unique index on `foundingSpot` decides who gets a number.
// Platform-wide counts only: nothing here returns a store.

export const FOUNDING_SPOTS_TAG = "founding-spots";

/**
 * The spots used so far. Deleted stores and ended free periods count too. Founding stores from
 * before D-143 have no number yet; each one still counts as a used spot.
 */
export async function foundingUse(): Promise<FoundingUse> {
  const { stores } = await collections();
  const docs = await stores
    .find({ $or: [{ foundingSpot: { $gte: 1 } }, { planTier: "founding" }] }, { projection: { foundingSpot: 1 } })
    .toArray();
  const taken = docs.flatMap((doc) => (typeof doc.foundingSpot === "number" ? [doc.foundingSpot] : []));
  return { taken, unnumbered: docs.length - taken.length };
}

/**
 * Runs `write` with a free founding spot, or with null when all are used. `write` must save the number
 * in the same single write as the rest, so the unique index decides between people at the same moment.
 * When someone else got the number first, nothing was saved and the next free number is tried.
 */
export async function withFoundingSpot<T>(write: (spot: number | null) => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < FOUNDING_SPOTS; attempt += 1) {
    const spot = nextFoundingSpot(await foundingUse());
    if (spot === null) break;
    try {
      return await write(spot);
    } catch (error) {
      if (!isDuplicateKeyError(error, "foundingSpot")) throw error;
    }
  }
  return write(null);
}

/** Whether a founding spot is free right now, for new outreach and social texts. No offer when unsure. */
export async function foundingOpenNow(): Promise<boolean> {
  try {
    return nextFoundingSpot(await foundingUse()) !== null;
  } catch {
    return false;
  }
}

/**
 * Founding availability for the public marketing and signup pages. Use it inside <Suspense>. It waits
 * for a real request first: a short cache life alone does not stop a build from running the query,
 * and the first database use also creates missing indexes (D-143).
 */
export async function getFoundingStatus(): Promise<FoundingStatus> {
  await connection();
  return cachedFoundingStatus();
}

/** Cached for seconds, so busy pages do not repeat the query; cleared by `invalidateFoundingSpots`. */
async function cachedFoundingStatus(): Promise<FoundingStatus> {
  "use cache";
  cacheTag(FOUNDING_SPOTS_TAG);
  cacheLife("seconds");
  try {
    return foundingStatusFrom(await foundingUse());
  } catch {
    return CLOSED_FOUNDING_STATUS;
  }
}

/** Clears cached founding availability after a spot is used. */
export async function invalidateFoundingSpots(): Promise<void> {
  try {
    const cache = await import("next/cache");
    cache.revalidateTag?.(FOUNDING_SPOTS_TAG, { expire: 0 });
    cache.revalidatePath?.("/");
    cache.revalidatePath?.("/pricing");
    cache.revalidatePath?.("/signup");
  } catch {
    // Safe no-op outside a Next.js request context (e.g. Vitest unit/integration runs).
  }
}
