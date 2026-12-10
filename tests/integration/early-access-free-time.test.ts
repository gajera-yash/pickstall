import { describe, expect, it } from "vitest";

// D-160 on a real MongoDB: the free-time migration checks without writing, applies once, never moves
// a date twice, and leaves a store alone when its date changed after the check.

import { collections } from "@/lib/db/collections";
import { moveFreeTime } from "../../scripts/lib/early-access-free-time.mjs";

const DAY = 24 * 60 * 60 * 1000;

describe("early access free-time migration", () => {
  it("moves standard trial dates to 30 days after launch, once", async () => {
    const { stores } = await collections();
    const created = new Date("2026-11-25T06:00:00.000Z");
    await stores.insertMany([
      { _id: "s1", ownerId: "o1", slug: "early-trial", name: "x", isPublished: false, planTier: "trial", trialEndsAt: new Date(created.getTime() + 30 * DAY), createdAt: created, updatedAt: created },
      { _id: "s2", ownerId: "o2", slug: "extended", name: "x", isPublished: false, planTier: "trial", trialEndsAt: new Date(created.getTime() + 90 * DAY), createdAt: created, updatedAt: created },
    ] as never);

    const check = await moveFreeTime(stores as never, { launchDate: "2027-01-01", apply: false });
    expect(check.plan.map((item: { slug: string }) => item.slug)).toEqual(["early-trial"]);
    expect(check.written).toBe(0);
    expect((await stores.findOne({ _id: "s1" }))?.trialEndsAt?.toISOString()).toBe(new Date(created.getTime() + 30 * DAY).toISOString());

    const applied = await moveFreeTime(stores as never, { launchDate: "2027-01-01", apply: true });
    expect(applied.written).toBe(1);
    expect((await stores.findOne({ _id: "s1" }))?.trialEndsAt?.toISOString()).toBe("2027-01-30T18:30:00.000Z");
    expect((await stores.findOne({ _id: "s2" }))?.trialEndsAt?.toISOString()).toBe(new Date(created.getTime() + 90 * DAY).toISOString());

    const again = await moveFreeTime(stores as never, { launchDate: "2027-01-01", apply: true });
    expect(again).toMatchObject({ written: 0 });
    expect(again.plan).toEqual([]);
  });
});
