import { describe, expect, it } from "vitest";

// D-157 on a real MongoDB: stuck stores get one draft per due nudge (a rerun writes nothing new),
// sending claims the draft once, a published store's draft is skipped, auto-send sends at once, the
// "no more tips" link stops nudges, and the report counts them.

import { collections } from "@/lib/db/collections";
import { getDb } from "@/lib/db/mongo";
import { coachRows, findStopLink, nudgeStats, sendNudge, setCoachAutoSend, stopByToken, writeDueNudges } from "@/lib/marketing/activation/coach";
import { templateNudgeWriter } from "@/lib/marketing/activation/writer";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

async function seedStore(slug: string, hoursAgo: number, now: Date, extra: Record<string, unknown> = {}) {
  const { stores } = await collections();
  const createdAt = new Date(now.getTime() - hoursAgo * HOUR);
  await stores.insertOne({ _id: `store-${slug}`, ownerId: `owner-${slug}`, slug, name: `${slug} store`, isPublished: false, createdAt, updatedAt: createdAt, ...extra } as never);
  const db = await getDb();
  await db.collection<{ _id: string; email: string; name: string }>("user").insertOne({ _id: `owner-${slug}`, email: `${slug}@example.com`, name: `${slug} Person` });
}

describe("activation coach", () => {
  it("drafts due nudges once, sends once, skips stores that moved on, and stops by link", async () => {
    // A date after launch, so early-access rules (D-160) do not apply here.
    const now = new Date("2027-03-01T05:00:00.000Z");
    await seedStore("early", 10, now);
    await seedStore("stuck", 60, now);
    await seedStore("ready", 60, now);
    await seedStore("old", 20 * 24, now);
    const { products, mktNudges, stores } = await collections();
    await products.insertOne({ _id: "product-ready", storeId: "store-ready", status: "published" } as never);

    const rows = await coachRows(now);
    expect(rows.map((row) => row.slug).sort()).toEqual(["early", "ready", "stuck"]);
    expect(rows.find((row) => row.slug === "ready")).toMatchObject({ step: "no_payments", productCount: 1, due: 1 });
    expect(rows.find((row) => row.slug === "early")?.due).toBeNull();

    const [first, racing] = await Promise.all([writeDueNudges(now, templateNudgeWriter), writeDueNudges(now, templateNudgeWriter)]);
    expect(first.drafted + racing.drafted).toBe(2);
    expect(first.sent + racing.sent).toBe(0);
    expect((await writeDueNudges(now, templateNudgeWriter)).drafted).toBe(0);

    const stuck = (await mktNudges.findOne({ storeId: "store-stuck" }))!;
    expect(stuck).toMatchObject({ number: 1, step: "no_product", status: "draft" });
    expect(stuck.body).toContain("Hi stuck,");
    expect(await sendNudge(stuck._id, "admin:founder", now)).toEqual({ ok: true });
    expect(await sendNudge(stuck._id, "admin:founder", now)).toEqual({ ok: false, reason: "not_draft" });
    expect(await mktNudges.findOne({ _id: stuck._id })).toMatchObject({ status: "sent", sentBy: "admin:founder" });

    // Published before the founder pressed Send: the draft is skipped, not sent.
    await stores.updateOne({ _id: "store-ready" }, { $set: { isPublished: true, publishedAt: now } });
    const ready = (await mktNudges.findOne({ storeId: "store-ready" }))!;
    expect(await sendNudge(ready._id, "admin:founder", now)).toEqual({ ok: false, reason: "store_moved_on" });
    expect((await mktNudges.findOne({ _id: ready._id }))?.status).toBe("skipped");

    // Five days later: the second nudge for "stuck" and the first for "early" (now old enough), both sent at once.
    await setCoachAutoSend(true, now);
    const later = new Date(now.getTime() + 5 * DAY + HOUR);
    const second = await writeDueNudges(later, templateNudgeWriter);
    expect(second).toMatchObject({ drafted: 2, sent: 2 });
    expect(await mktNudges.findOne({ storeId: "store-stuck", number: 2 })).toMatchObject({ status: "sent", sentBy: "system:auto" });

    const stats = await nudgeStats({ $gte: new Date(now.getTime() - HOUR), $lt: new Date(later.getTime() + HOUR) });
    expect(stats.sent).toBe(3);

    // The stop link: an unknown token changes nothing; the real one stops nudges for good.
    expect(await stopByToken("x".repeat(32))).toBe(false);
    expect(await findStopLink(stuck.stopToken)).toEqual({ storeName: "stuck store", stopped: false });
    expect(await stopByToken(stuck.stopToken)).toBe(true);
    expect(await findStopLink(stuck.stopToken)).toEqual({ storeName: "stuck store", stopped: true });
    expect((await coachRows(later)).find((row) => row.slug === "stuck")).toMatchObject({ optedOut: true, due: null });
  });
});

describe("activation coach before launch (D-160)", () => {
  it("drafts only the add-a-product nudge", async () => {
    const now = new Date("2026-12-12T05:00:00.000Z");
    await seedStore("empty", 60, now);
    await seedStore("hasproduct", 60, now);
    const { products, mktNudges } = await collections();
    await products.insertOne({ _id: "product-hasproduct", storeId: "store-hasproduct", status: "published" } as never);

    const rows = await coachRows(now);
    expect(rows.find((row) => row.slug === "empty")).toMatchObject({ step: "no_product", due: 1 });
    expect(rows.find((row) => row.slug === "hasproduct")).toMatchObject({ step: "no_payments", due: null });
    expect((await writeDueNudges(now, templateNudgeWriter)).drafted).toBe(1);
    expect(await mktNudges.countDocuments({ storeId: "store-hasproduct" })).toBe(0);
  });
});
