import "server-only";

import { randomUUID } from "node:crypto";

import { deletedAccountKey } from "@/lib/account/deleted-key";
import { canonicalEmail } from "@/lib/auth/email-rules";
import { DEFAULT_CURRENCY, FOUNDING_SPOTS } from "@/lib/config";
import { collections } from "@/lib/db/collections";
import { isDuplicateKeyError } from "@/lib/db/mongo";
import { logger } from "@/lib/logger";
import type { StoreAcquisition } from "@/lib/marketing/acquisition";
import { foundingEndFrom, trialEndFrom } from "@/lib/plans/access";
import { countFoundingStores, invalidateFoundingSpots } from "@/lib/plans/founding";
import { storeNameFromUsername } from "@/lib/stores/store-name";
import { DEFAULT_THEME } from "@/lib/themes";

export type DraftStoreResult = "created" | "taken" | "has_store" | "email_used" | "error";

/**
 * Creates the user's draft (unpublished) store. `ownerId` must come from the verified session.
 * The unique indexes decide taken usernames, one store per user and one store per inbox
 * (lib/db/mongo.ts, D-071). Call checkNewStore first for a clear message. The store name starts as
 * the username the creator picked (D-044). `acquisition` is where the signup came from (D-119),
 * already cleaned by `acquisitionFrom`; null for a direct signup.
 */
export async function createDraftStore(ownerId: string, username: string, ownerEmail: string, acquisition: StoreAcquisition | null = null): Promise<DraftStoreResult> {
  const now = new Date();
  const ownerEmailKey = canonicalEmail(ownerEmail);
  try {
    const { stores, deletedAccounts } = await collections();
    // The same person had a store before and deleted it: no second free trial or founding spot (D-074).
    const returning = ownerEmailKey ? (await deletedAccounts.findOne({ _id: deletedAccountKey(ownerEmailKey) }, { projection: { _id: 1 } })) !== null : false;
    const isFounding = !returning && (await countFoundingStores()) < FOUNDING_SPOTS;
    const foundingEndsAt = isFounding ? foundingEndFrom(now) : null;
    await stores.insertOne({
      _id: randomUUID(),
      ownerId,
      ...(ownerEmailKey ? { ownerEmailKey } : {}),
      // First FOUNDING_SPOTS creators receive 6 months free; afterwards everyone gets a 1-month trial.
      planTier: isFounding ? "founding" : "trial",
      trialEndsAt: returning ? now : foundingEndsAt ?? trialEndFrom(now),
      ...(foundingEndsAt ? { foundingEndsAt } : {}),
      slug: username,
      name: storeNameFromUsername(username),
      bio: null,
      avatarUrl: null,
      socialLinks: [],
      theme: { ...DEFAULT_THEME },
      currency: DEFAULT_CURRENCY,
      stripeAccountId: null,
      stripeChargesEnabled: false,
      isPublished: false,
      ...(acquisition ? { acquisition } : {}),
      createdAt: now,
      updatedAt: now,
    });
    if (isFounding) await invalidateFoundingSpots();
    return "created";
  } catch (error) {
    if (isDuplicateKeyError(error, "ownerId")) return "has_store";
    if (isDuplicateKeyError(error, "slug")) return "taken";
    if (isDuplicateKeyError(error, "ownerEmailKey")) return "email_used";
    logger.error("stores.create_draft_failed", { name: error instanceof Error ? error.name : undefined });
    return "error";
  }
}
