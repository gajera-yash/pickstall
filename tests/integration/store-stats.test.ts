import { randomUUID } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

// Store activity totals on a real MongoDB (D-144): exact under load, only for what buyers can see,
// only the owner's own, and gone with the account.

vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), revalidatePath: vi.fn(), cacheTag: vi.fn(), cacheLife: vi.fn() }));

import { prepareAccountDeletion } from "@/lib/account/delete-account";
import { STORE_STATS_IP_LIMIT, STORE_STATS_KEEP_DAYS, STORE_STATS_STORE_LIMIT } from "@/lib/config";
import { collections, type ProductDoc, type StoreDoc } from "@/lib/db/collections";
import { rateLimitKey } from "@/lib/rate-limit";
import { storeActivity } from "@/lib/store-stats/queries";
import { recordStoreStat, type StatVisitor } from "@/lib/store-stats/record";
import type { StoreStatInput } from "@/lib/store-stats/rules";

import { seedProduct, seedStore } from "./fixtures";

const DAY = 24 * 60 * 60 * 1000;
const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";
const NONE = { storeViews: 0, productViews: 0, buyClicks: 0 };

/** A new visitor each time, so one test's limit never affects another. */
const visitor = (overrides: Partial<StatVisitor> = {}): StatVisitor => ({ ipHash: randomUUID(), userAgent: CHROME, userId: async () => null, ...overrides });

async function shop(store: Partial<StoreDoc> = {}, product: Partial<ProductDoc> = {}) {
  const doc = await seedStore({ trialEndsAt: new Date(Date.now() + 10 * DAY), planTier: "trial", ...store });
  const item = await seedProduct(doc._id, { status: "published", ...product });
  const events: StoreStatInput[] = [
    { event: "store_view", store: doc.slug },
    { event: "product_view", store: doc.slug, product: item.slug },
    { event: "buy_click", store: doc.slug, product: item.slug },
  ];
  return { store: doc, product: item, events };
}

async function records(storeId: string) {
  const { storeDailyStats } = await collections();
  return storeDailyStats.find({ storeId }).toArray();
}

describe("counting", () => {
  it("adds each event to its own total, and saves nothing about the visitor", async () => {
    const { store, events } = await shop();
    const now = new Date("2026-12-01T23:59:59Z");
    await (await collections()).stores.updateOne({ _id: store._id }, { $set: { trialEndsAt: new Date("2027-06-01") } });
    for (const event of [...events, events[0]!]) expect(await recordStoreStat(event, visitor(), now)).toBe(true);

    expect(await storeActivity(store._id, 30, now)).toEqual({ storeViews: 2, productViews: 1, buyClicks: 1 });
    expect(await records(store._id)).toEqual([
      { _id: `${store._id}:2026-12-01`, storeId: store._id, day: "2026-12-01", storeViews: 2, productViews: 1, buyClicks: 1, expiresAt: new Date(Date.parse("2026-12-01") + STORE_STATS_KEEP_DAYS * DAY) },
    ]);
  });

  it("counts exactly 50 when 50 views arrive at once, in one record", async () => {
    const { store, events } = await shop();
    const results = await Promise.all(Array.from({ length: 50 }, () => recordStoreStat(events[0]!, visitor())));
    expect(results.every(Boolean)).toBe(true);
    expect(await storeActivity(store._id, 30)).toEqual({ ...NONE, storeViews: 50 });
    expect(await records(store._id)).toHaveLength(1);
  });

  it("uses UTC days, also across months, and only the asked period", async () => {
    const { store, events } = await shop({ trialEndsAt: new Date("2028-01-01") });
    const at = (iso: string) => recordStoreStat(events[0]!, visitor(), new Date(iso));
    await at("2026-11-30T23:59:59Z");
    await at("2026-12-01T00:00:00Z");
    expect((await records(store._id)).map((doc) => doc.day).sort()).toEqual(["2026-11-30", "2026-12-01"]);

    const views = async (days: number, iso: string) => (await storeActivity(store._id, days, new Date(iso))).storeViews;
    expect(await views(30, "2026-12-01T12:00:00Z")).toBe(2);
    expect(await views(30, "2026-12-29T23:59:59Z")).toBe(2); // Nov 30 is day 30
    expect(await views(30, "2026-12-30T00:00:00Z")).toBe(1);
    expect(await views(90, "2026-12-30T00:00:00Z")).toBe(2);
    expect(await views(30, "2026-11-30T23:59:59Z")).toBe(1); // nothing from a later day
  });

  it("has an index that removes old totals", async () => {
    const { storeDailyStats } = await collections();
    await storeDailyStats.findOne({});
    expect(await storeDailyStats.indexes()).toContainEqual(expect.objectContaining({ name: "store_daily_stats_ttl", key: { expiresAt: 1 }, expireAfterSeconds: 0 }));
  });
});

describe("what is not counted", () => {
  it.each<[string, Partial<StoreDoc>]>([
    ["draft", { isPublished: false }],
    ["paused", { trialEndsAt: new Date(Date.now() - DAY) }],
    ["suspended", { suspendedAt: new Date() }],
    ["deleted", { deletedAt: new Date() }],
  ])("a %s store", async (_name, overrides) => {
    const { store, events } = await shop(overrides);
    for (const event of events) expect(await recordStoreStat(event, visitor())).toBe(false);
    expect(await records(store._id)).toEqual([]);
  });

  it("a draft or unknown product, another store's product, or an unknown store", async () => {
    const mine = await shop();
    const draft = await seedProduct(mine.store._id, { status: "draft" });
    const other = await shop();
    const theirs = await seedProduct(other.store._id, { status: "published", slug: `theirs-${randomUUID().slice(0, 8)}` });
    for (const product of [draft.slug, theirs.slug, "no-such-product"]) {
      expect(await recordStoreStat({ event: "product_view", store: mine.store.slug, product }, visitor())).toBe(false);
      expect(await recordStoreStat({ event: "buy_click", store: mine.store.slug, product }, visitor())).toBe(false);
    }
    expect(await recordStoreStat({ event: "store_view", store: "no-such-store" }, visitor())).toBe(false);
    expect([...(await records(mine.store._id)), ...(await records(other.store._id))]).toEqual([]);
  });

  it("the signed-in owner, but another signed-in person is", async () => {
    const { store, events } = await shop();
    expect(await recordStoreStat(events[0]!, visitor({ userId: async () => store.ownerId }))).toBe(false);
    expect(await recordStoreStat(events[0]!, visitor({ userId: async () => randomUUID() }))).toBe(true);
    expect(await storeActivity(store._id, 30)).toEqual({ ...NONE, storeViews: 1 });
  });

  it("bots, and anything when the limit cannot be checked", async () => {
    const { store, events } = await shop();
    expect(await recordStoreStat(events[0]!, visitor({ userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" }))).toBe(false);
    expect(await recordStoreStat(events[0]!, visitor({ userAgent: null }))).toBe(false);
    expect(await recordStoreStat(events[0]!, visitor({ ipHash: null }))).toBe(false);
    expect(await records(store._id)).toEqual([]);
  });
});

describe("limits", () => {
  it("stop one network, without touching others, and keep no readable IP hash", async () => {
    const { store, events } = await shop();
    const one = visitor();
    const { rateLimits } = await collections();
    const key = rateLimitKey("store-stats:ip", one.ipHash!);
    await rateLimits.insertOne({ _id: key, count: STORE_STATS_IP_LIMIT.max - 1, expiresAt: new Date(Date.now() + 60_000) });
    expect([await recordStoreStat(events[0]!, one), await recordStoreStat(events[0]!, one), await recordStoreStat(events[0]!, visitor())]).toEqual([true, false, true]);
    expect(await storeActivity(store._id, 30)).toEqual({ ...NONE, storeViews: 2 });
    expect(key).not.toContain(one.ipHash);
  });

  it("stop one store, whoever sends, without touching other stores", async () => {
    const [busy, quiet] = [await shop(), await shop()];
    const { rateLimits } = await collections();
    await rateLimits.insertOne({ _id: rateLimitKey("store-stats:store", busy.store._id), count: STORE_STATS_STORE_LIMIT.max, expiresAt: new Date(Date.now() + 60_000) });
    expect([await recordStoreStat(busy.events[0]!, visitor()), await recordStoreStat(quiet.events[0]!, visitor())]).toEqual([false, true]);
  });

  it("are not used up for a store by activity that does not count", async () => {
    const { store, events } = await shop();
    await recordStoreStat(events[0]!, visitor({ userId: async () => store.ownerId }));
    await recordStoreStat({ event: "product_view", store: store.slug, product: "no-such-product" }, visitor());
    const { rateLimits } = await collections();
    expect(await rateLimits.findOne({ _id: rateLimitKey("store-stats:store", store._id) })).toBeNull();
  });
});

describe("ownership", () => {
  it("shows a creator only their own totals", async () => {
    const [mine, other] = [await shop(), await shop()];
    await recordStoreStat(mine.events[0]!, visitor());
    for (const event of other.events) await recordStoreStat(event, visitor());
    expect(await storeActivity(mine.store._id, 90)).toEqual({ ...NONE, storeViews: 1 });

    // Even a record filed under my id, but belonging to another store, is never read as mine.
    const { storeDailyStats } = await collections();
    const day = new Date(Date.now() - DAY).toISOString().slice(0, 10);
    await storeDailyStats.insertOne({ _id: `${mine.store._id}:${day}`, storeId: other.store._id, day, storeViews: 99, expiresAt: new Date(Date.now() + DAY) });
    expect(await storeActivity(mine.store._id, 90)).toEqual({ ...NONE, storeViews: 1 });
  });

  it("deleting an account deletes only that store's totals", async () => {
    const [gone, kept] = [await shop(), await shop()];
    for (const item of [gone, kept]) await recordStoreStat(item.events[0]!, visitor());
    await prepareAccountDeletion({ id: gone.store.ownerId, email: `${randomUUID()}@example.com` });
    expect(await records(gone.store._id)).toEqual([]);
    expect(await records(kept.store._id)).toHaveLength(1);
    expect(await recordStoreStat(gone.events[0]!, visitor())).toBe(false);
  });
});
