import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const updateOne = vi.fn(async () => ({ matchedCount: 1 }));
vi.mock("@/lib/db/collections", () => ({ collections: async () => ({ stores: { updateOne } }) }));

import { activeStampDue, markStoreActive } from "@/lib/stores/activity";

const NOW = new Date("2026-12-11T10:00:00Z");

describe("last active stamp (D-162)", () => {
  beforeEach(() => updateOne.mockClear());

  it("is due when missing or older than an hour", () => {
    expect(activeStampDue(null, NOW)).toBe(true);
    expect(activeStampDue(new Date(NOW.getTime() - 59 * 60_000), NOW)).toBe(false);
    expect(activeStampDue(new Date(NOW.getTime() - 61 * 60_000), NOW)).toBe(true);
  });

  it("writes only the session's own store, and only when due", async () => {
    await markStoreActive("store-a", new Date(NOW.getTime() - 10 * 60_000), NOW);
    expect(updateOne).not.toHaveBeenCalled();
    await markStoreActive("store-a", null, NOW);
    expect(updateOne).toHaveBeenCalledTimes(1);
    const [filter, update] = updateOne.mock.calls[0] as unknown as [Record<string, unknown>, Record<string, unknown>];
    expect(filter._id).toBe("store-a");
    expect(update).toEqual({ $set: { lastActiveAt: NOW } });
  });
});
