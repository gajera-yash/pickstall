import "server-only";

import { randomUUID } from "node:crypto";

import { isReturningAccount } from "@/lib/account/returning";
import { canonicalEmail } from "@/lib/auth/email-rules";
import { DEFAULT_CURRENCY, WEBSITE_LAYOUT_OPEN } from "@/lib/config";
import { collections } from "@/lib/db/collections";
import { isDuplicateKeyError } from "@/lib/db/mongo";
import { logger } from "@/lib/logger";
import type { StoreAcquisition } from "@/lib/marketing/acquisition";
import { freeTimeStart } from "@/lib/landing/launch";
import { foundingEndFrom, trialEndFrom } from "@/lib/plans/access";
import { invalidateFoundingSpots, withFoundingSpot } from "@/lib/plans/founding";
import { storeNameFromUsername } from "@/lib/stores/store-name";
import { NEW_STORE_DESIGN } from "@/lib/store-design/rules";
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
    const { stores } = await collections();
    const returning = await isReturningAccount(ownerEmail);
    // The store and its founding spot are one insert (D-143): both are saved, or neither is.
    const insert = async (foundingSpot: number | null) => {
      await stores.insertOne({
        _id: randomUUID(),
        ownerId,
        ...(ownerEmailKey ? { ownerEmailKey } : {}),
        // The normal trial date is kept next to the founding one, so a shortened grant stays short.
        // Free time counts from launch day for stores made before it (early access, D-160).
        ...(foundingSpot === null ? { planTier: "trial" as const } : { planTier: "founding" as const, foundingSpot, foundingEndsAt: foundingEndFrom(freeTimeStart(now)) }),
        trialEndsAt: returning ? now : trialEndFrom(freeTimeStart(now)),
        slug: username,
        name: storeNameFromUsername(username),
        bio: null,
        avatarUrl: null,
        socialLinks: [],
        // New stores start as a website once that layout is open (D-149); existing stores never change.
        theme: WEBSITE_LAYOUT_OPEN ? { ...DEFAULT_THEME, custom: NEW_STORE_DESIGN } : { ...DEFAULT_THEME },
        currency: DEFAULT_CURRENCY,
        stripeAccountId: null,
        stripeChargesEnabled: false,
        isPublished: false,
        ...(acquisition ? { acquisition } : {}),
        createdAt: now,
        updatedAt: now,
      });
      return foundingSpot;
    };
    const spot = returning ? await insert(null) : await withFoundingSpot(insert);
    if (spot !== null) await invalidateFoundingSpots();
    return "created";
  } catch (error) {
    if (isDuplicateKeyError(error, "ownerId")) return "has_store";
    if (isDuplicateKeyError(error, "slug")) return "taken";
    if (isDuplicateKeyError(error, "ownerEmailKey")) return "email_used";
    logger.error("stores.create_draft_failed", { name: error instanceof Error ? error.name : undefined });
    return "error";
  }
}
