import { beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => {
  class DuplicateKey extends Error {
    constructor(public readonly field: string) {
      super("E11000 duplicate key");
    }
  }
  return {
    insertOne: vi.fn(),
    countDocuments: vi.fn(async () => 0),
    deletedFindOne: vi.fn(async () => null as { _id: string } | null),
    DuplicateKey,
  };
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/logger", () => ({ logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/db/collections", () => ({
  collections: vi.fn(async () => ({
    stores: { insertOne: hoisted.insertOne, countDocuments: hoisted.countDocuments },
    deletedAccounts: { findOne: hoisted.deletedFindOne },
  })),
}));
vi.mock("@/lib/db/mongo", () => ({
  isDuplicateKeyError: (error: unknown, field?: string) =>
    error instanceof hoisted.DuplicateKey && (field === undefined || error.field === field),
}));

import { FOUNDING_SPOTS, TRIAL_DAYS } from "@/lib/config";
import { createDraftStore } from "@/lib/stores/create-draft-store";

const ownerId = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  vi.clearAllMocks();
  hoisted.countDocuments.mockResolvedValue(0);
  hoisted.deletedFindOne.mockResolvedValue(null);
});

describe("createDraftStore", () => {
  it("gives the first 10 new stores a 6-month founding period while spots remain", async () => {
    hoisted.countDocuments.mockResolvedValueOnce(FOUNDING_SPOTS - 1);
    hoisted.insertOne.mockResolvedValue({ acknowledged: true });
    expect(await createDraftStore(ownerId, "maya-books", "M.aya+shop@Gmail.com")).toBe("created");
    expect(hoisted.insertOne).toHaveBeenCalledWith(
      expect.objectContaining({
        ownerId,
        ownerEmailKey: "maya@gmail.com",
        slug: "maya-books",
        name: "Maya Books",
        currency: "usd",
        theme: { preset: "clean", accent: "#0056FF" },
        planTier: "founding",
        foundingEndsAt: expect.any(Date),
        trialEndsAt: expect.any(Date),
        isPublished: false,
        stripeAccountId: null,
        stripeChargesEnabled: false,
      }),
    );
    const doc = hoisted.insertOne.mock.calls[0]?.[0] as { _id: string; foundingEndsAt: Date; trialEndsAt: Date };
    expect(doc._id).toMatch(/^[0-9a-f-]{36}$/);
    expect(doc.trialEndsAt.getTime()).toBe(doc.foundingEndsAt.getTime());
    expect(doc.foundingEndsAt.getTime() - Date.now()).toBeGreaterThan(150 * 24 * 60 * 60 * 1000);
  });

  it("gives new stores a 30-day free trial once all 10 founding spots are filled", async () => {
    hoisted.countDocuments.mockResolvedValueOnce(FOUNDING_SPOTS);
    hoisted.insertOne.mockResolvedValue({ acknowledged: true });
    expect(await createDraftStore(ownerId, "spot-eleven", "eleven@gmail.com")).toBe("created");
    const doc = hoisted.insertOne.mock.calls[0]?.[0] as { planTier: string; foundingEndsAt?: Date; trialEndsAt: Date; createdAt: Date };
    expect(doc.planTier).toBe("trial");
    expect(doc.foundingEndsAt).toBeUndefined();
    expect(doc.trialEndsAt.getTime() - doc.createdAt.getTime()).toBe(TRIAL_DAYS * 24 * 60 * 60 * 1000);
  });

  it("does not grant a founding spot or second trial to a returning deleted account", async () => {
    hoisted.countDocuments.mockResolvedValueOnce(0);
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
