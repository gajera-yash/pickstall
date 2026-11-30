import "server-only";

import { collections } from "@/lib/db/collections";
import { foundingEndFrom } from "@/lib/plans/access";
import { withFoundingSpot } from "@/lib/plans/founding";

// Platform admin changes (D-105). Called only from lib/admin/actions.ts after requireAdmin(). None of
// them moves money or touches payments, cards or Better Auth's collections, and nothing is deleted.

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Pushes the free trial out by `days`, from now or from its current end if that is later. During a
 * founding period it starts after that too, so the extra days are really extra (D-143).
 */
export async function extendTrial(storeId: string, days: number, now: Date = new Date()): Promise<Date | null> {
  const { stores } = await collections();
  const store = await stores.findOne({ _id: storeId }, { projection: { trialEndsAt: 1, planTier: 1, foundingEndsAt: 1 } });
  if (!store) return null;
  const foundingEndsAt = store.planTier === "founding" ? (store.foundingEndsAt?.getTime() ?? 0) : 0;
  const from = Math.max(now.getTime(), store.trialEndsAt?.getTime() ?? 0, foundingEndsAt);
  const until = new Date(from + days * DAY_MS);
  await stores.updateOne({ _id: storeId }, { $set: { trialEndsAt: until, updatedAt: now } });
  return until;
}

/**
 * Makes the store a founding creator (free) for `months` from now (D-143). A store that is or was one
 * keeps its spot and only gets the new date. Any other store uses one of the spots; "full" when none
 * is left. Null for an unknown or deleted store.
 */
export async function grantFounding(storeId: string, months: number, now: Date = new Date()): Promise<Date | "full" | null> {
  const { stores } = await collections();
  const until = foundingEndFrom(now, months);
  const active = { _id: storeId, deletedAt: { $exists: false } };

  const changeDate = async (): Promise<Date | null> => {
    const store = await stores.findOne({ ...active, planTier: "founding" }, { projection: { trialEndsAt: 1, foundingEndsAt: 1 } });
    if (!store) return null;
    // Signups before D-143 got a trial date equal to their founding date. It would keep a shortened
    // grant open, so it moves too. A trial date an admin set differently stays as it is.
    const trialEnd = store.trialEndsAt?.getTime();
    const moveTrial = trialEnd !== undefined && trialEnd === store.foundingEndsAt?.getTime() && trialEnd > until.getTime();
    await stores.updateOne(active, { $set: { foundingEndsAt: until, ...(moveTrial ? { trialEndsAt: until } : {}), updatedAt: now } });
    return until;
  };

  const changed = await changeDate();
  if (changed) return changed;
  if (!(await stores.findOne(active, { projection: { _id: 1 } }))) return null;

  const granted = await withFoundingSpot(async (foundingSpot) => {
    if (foundingSpot === null) return "full" as const;
    // Not if another grant got here first: the store must never use two spots.
    const result = await stores.updateOne(
      { ...active, planTier: { $ne: "founding" }, foundingSpot: { $exists: false } },
      { $set: { planTier: "founding", foundingSpot, foundingEndsAt: until, updatedAt: now } },
    );
    return result.matchedCount === 1 ? until : null;
  });
  // Another grant may have made it a founding store meanwhile, and used the last spot doing so.
  return granted instanceof Date ? granted : ((await changeDate()) ?? granted);
}

/** Suspends or restores a store. A suspended store is hidden and cannot sell or publish. */
export async function setStoreSuspended(storeId: string, suspended: boolean, reason: string | null, now: Date = new Date()): Promise<boolean> {
  const { stores } = await collections();
  const result = await stores.updateOne({ _id: storeId }, suspended ? { $set: { suspendedAt: now, suspendReason: reason, updatedAt: now } } : { $set: { suspendedAt: null, suspendReason: null, updatedAt: now } });
  return result.matchedCount === 1;
}

/** Turns a store's broadcasts and welcome emails off or on again. */
export async function setBroadcastsBlocked(storeId: string, blocked: boolean, now: Date = new Date()): Promise<boolean> {
  const { stores } = await collections();
  const result = await stores.updateOne({ _id: storeId }, { $set: { broadcastsBlocked: blocked, updatedAt: now } });
  return result.matchedCount === 1;
}

/** Takes a published product off its store (back to draft). Returns its store id, or null. */
export async function unpublishProductAsAdmin(productId: string, now: Date = new Date()): Promise<string | null> {
  const { products } = await collections();
  const product = await products.findOneAndUpdate({ _id: productId, status: "published" }, { $set: { status: "draft", updatedAt: now } }, { projection: { storeId: 1 } });
  return product?.storeId ?? null;
}
