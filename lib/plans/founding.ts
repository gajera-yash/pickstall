import "server-only";

import { cacheLife, cacheTag } from "next/cache";

import { FOUNDING_SPOTS } from "@/lib/config";
import { collections } from "@/lib/db/collections";
import { CLOSED_FOUNDING_STATUS, foundingStatusFrom, type FoundingStatus } from "@/lib/plans/access";

// Tracks the limited 6-month-free founding creator spots (D-072). Once FOUNDING_SPOTS non-deleted
// stores have claimed `planTier: "founding"`, `isOpen` flips false, the public founding offer hides,
// and new signups receive the standard 30-day free trial instead.

export const FOUNDING_SPOTS_TAG = "founding-spots";
const FOUNDING_STORE_FILTER = { planTier: "founding" as const, deletedAt: { $exists: false } };

/** Live count of stores that claimed a founding spot. */
export async function countFoundingStores(): Promise<number> {
  const { stores } = await collections();
  return stores.countDocuments(FOUNDING_STORE_FILTER);
}

/**
 * Cached founding availability for public marketing and signup pages. Uses a short cache life so
 * Next.js resolves it at request time rather than freezing an offline build state, while still
 * avoiding repeated DB hits and supporting immediate invalidation via `invalidateFoundingSpots`.
 */
export async function getFoundingStatus(): Promise<FoundingStatus> {
  "use cache";
  cacheTag(FOUNDING_SPOTS_TAG);
  cacheLife("seconds");
  try {
    return foundingStatusFrom(await countFoundingStores(), FOUNDING_SPOTS);
  } catch {
    return CLOSED_FOUNDING_STATUS;
  }
}

/** Clears cached founding availability after a spot is claimed, granted, or freed. */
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
