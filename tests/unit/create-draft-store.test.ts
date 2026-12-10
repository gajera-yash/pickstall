import { beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => {
  class DuplicateKey extends Error {
    constructor(public readonly field: string) {
      super("E11000 duplicate key");
    }
  }
  return {
    insertOne: vi.fn(),
    used: [] as { foundingSpot?: number }[],
    deletedFindOne: vi.fn(async () => null as { _id: string } | null),
    DuplicateKey,
  };
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/logger", () => ({ logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/db/collections", () => ({
  collections: vi.fn(async () => ({
    stores: { insertOne: hoisted.insertOne, find: () => ({ toArray: async () => hoisted.used }) },
    deletedAccounts: { findOne: hoisted.deletedFindOne },
  })),
}));
vi.mock("@/lib/db/mongo", () => ({
  isDuplicateKeyError: (error: unknown, field?: string) =>
    error instanceof hoisted.DuplicateKey && (field === undefined || error.field === field),
}));

import { FOUNDING_SPOTS, TRIAL_DAYS } from "@/lib/config";
import { freeTimeStart, launchStart } from "@/lib/landing/launch";
import { createDraftStore } from "@/lib/stores/create-draft-store";

const spots = (count: number) => Array.from({ length: count }, (_, index) => ({ foundingSpot: index + 1 }));
const ownerId = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  vi.clearAllMocks();
  hoisted.used = [];
  hoisted.deletedFindOne.mockResolvedValue(null);
});

describe("createDraftStore", () => {
  it("gives the first 10 new stores a 6-month founding period while spots remain", async () => {
    hoisted.used = spots(FOUNDING_SPOTS - 1);
    hoisted.insertOne.mockResolvedValue({ acknowledged: true });
    expect(await createDraftStore(ownerId, "maya-books", "M.aya+shop@Gmail.com")).toBe("created");
    expect(hoisted.insertOne).toHaveBeenCalledWith(
      expect.objectContaining({
        ownerId,
        ownerEmailKey: "maya@gmail.com",
        slug: "maya-books",
        name: "Maya Books",
        currency: "usd",
        // Tests run with the Website layout open (D-149), so new stores start with it.
        theme: expect.objectContaining({ preset: "clean", accent: "#0056FF", custom: expect.objectContaining({ layout: "website" }) }),
        planTier: "founding",
        foundingSpot: FOUNDING_SPOTS,
        foundingEndsAt: expect.any(Date),
        trialEndsAt: expect.any(Date),
        isPublished: false,
        stripeAccountId: null,
        stripeChargesEnabled: false,
      }),
    );
    const doc = hoisted.insertOne.mock.calls[0]?.[0] as { _id: string; foundingEndsAt: Date; trialEndsAt: Date; createdAt: Date };
    expect(doc._id).toMatch(/^[0-9a-f-]{36}$/);
    // The normal trial date, not the founding one: a shortened grant must really end (D-143).
    expect(doc.trialEndsAt.getTime() - freeTimeStart(doc.createdAt).getTime()).toBe(TRIAL_DAYS * 24 * 60 * 60 * 1000);
    expect(doc.foundingEndsAt.getTime() - Date.now()).toBeGreaterThan(150 * 24 * 60 * 60 * 1000);
  });

  it("tries the next spot when someone else just took one, and keeps the username error", async () => {
    hoisted.insertOne.mockImplementationOnce(async () => {
      hoisted.used = spots(1);
      throw new hoisted.DuplicateKey("foundingSpot");
    });
    hoisted.insertOne.mockResolvedValueOnce({ acknowledged: true });
    expect(await createDraftStore(ownerId, "maya", "maya@gmail.com")).toBe("created");
    expect(hoisted.insertOne.mock.calls.map((call) => (call[0] as { foundingSpot?: number }).foundingSpot)).toEqual([1, 2]);

    hoisted.insertOne.mockRejectedValueOnce(new hoisted.DuplicateKey("slug"));
    expect(await createDraftStore(ownerId, "maya", "maya@gmail.com")).toBe("taken");
  });

  it("gives new stores a 30-day free trial once all 10 founding spots are filled", async () => {
    hoisted.used = spots(FOUNDING_SPOTS);
    hoisted.insertOne.mockResolvedValue({ acknowledged: true });
    expect(await createDraftStore(ownerId, "spot-eleven", "eleven@gmail.com")).toBe("created");
    const doc = hoisted.insertOne.mock.calls[0]?.[0] as { planTier: string; foundingEndsAt?: Date; trialEndsAt: Date; createdAt: Date };
    expect(doc.planTier).toBe("trial");
    expect(doc.foundingEndsAt).toBeUndefined();
    expect(doc.trialEndsAt.getTime() - freeTimeStart(doc.createdAt).getTime()).toBe(TRIAL_DAYS * 24 * 60 * 60 * 1000);
  });

  it("counts an early signup's free time from launch day, a later one's from signup (D-160)", async () => {
    vi.useFakeTimers();
    try {
      hoisted.used = spots(FOUNDING_SPOTS);
      hoisted.insertOne.mockResolvedValue({ acknowledged: true });
      vi.setSystemTime(new Date("2026-12-10T06:00:00.000Z"));
      await createDraftStore(ownerId, "early-one", "early@gmail.com");
      const early = hoisted.insertOne.mock.calls.at(-1)?.[0] as { trialEndsAt: Date };
      expect(early.trialEndsAt.getTime()).toBe(launchStart().getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000);

      vi.setSystemTime(new Date("2027-02-10T06:00:00.000Z"));
      await createDraftStore(ownerId, "later-one", "later@gmail.com");
      const later = hoisted.insertOne.mock.calls.at(-1)?.[0] as { trialEndsAt: Date; createdAt: Date };
      expect(later.trialEndsAt.getTime() - later.createdAt.getTime()).toBe(TRIAL_DAYS * 24 * 60 * 60 * 1000);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not grant a founding spot or second trial to a returning deleted account", async () => {
    hoisted.deletedFindOne.mockResolvedValueOnce({ _id: "deleted-hash" });
    hoisted.insertOne.mockResolvedValue({ acknowledged: true });
    expect(await createDraftStore(ownerId, "again-shop", "again@gmail.com")).toBe("created");
    const doc = hoisted.insertOne.mock.calls[0]?.[0] as { planTier: string; foundingEndsAt?: Date; trialEndsAt: Date; createdAt: Date };
    expect(doc.planTier).toBe("trial");
    expect(doc.foundingEndsAt).toBeUndefined();
    expect(doc.trialEndsAt.getTime()).toBe(doc.createdAt.getTime());
  });

  it("maps unique-index violations to taken, has_store or email_used", async () => {
    hoisted.insertOne.mockRejectedValueOnce(new hoisted.DuplicateKey("slug"));
    expect(await createDraftStore(ownerId, "maya", "maya@gmail.com")).toBe("taken");
    hoisted.insertOne.mockRejectedValueOnce(new hoisted.DuplicateKey("ownerId"));
    expect(await createDraftStore(ownerId, "maya", "maya@gmail.com")).toBe("has_store");
    hoisted.insertOne.mockRejectedValueOnce(new hoisted.DuplicateKey("ownerEmailKey"));
    expect(await createDraftStore(ownerId, "maya", "maya@gmail.com")).toBe("email_used");
  });

  it("returns error for anything else", async () => {
    hoisted.insertOne.mockRejectedValueOnce(new Error("network"));
    expect(await createDraftStore(ownerId, "maya", "maya@gmail.com")).toBe("error");
  });
});
