import { randomUUID } from "node:crypto";

import { beforeEach, describe, expect, it, vi } from "vitest";

// Founding spots on a real MongoDB (D-143): never more than FOUNDING_SPOTS, whoever asks at the same
// moment, and a used spot never opens again. The admin script and the migration run here too.

vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), revalidatePath: vi.fn(), cacheTag: vi.fn(), cacheLife: vi.fn() }));

vi.mock("next/server", async () => ({ ...(await vi.importActual<object>("next/server")), connection: async () => undefined }));

import { prepareAccountDeletion } from "@/lib/account/delete-account";
import { isReturningAccount } from "@/lib/account/returning";
import { extendTrial, grantFounding } from "@/lib/admin/mutations";
import { FOUNDING_SPOTS } from "@/lib/config";
import { collections, type StoreDoc } from "@/lib/db/collections";
import { foundingEndFrom, nextFoundingSpot, storeAccess } from "@/lib/plans/access";
import { foundingOpenNow, foundingUse, getFoundingStatus } from "@/lib/plans/founding";
import { createDraftStore } from "@/lib/stores/create-draft-store";

import * as script from "../../scripts/lib/founding-spots.mjs";
import { seedStore } from "./fixtures";

const DAY = 24 * 60 * 60 * 1000;
const inDays = (days: number) => new Date(Date.now() + days * DAY);

// Only the in-memory test database (global-setup.ts): each test starts with every spot free.
beforeEach(async () => {
  expect(process.env.MONGODB_URI).toMatch(/^mongodb:\/\/(127\.0\.0\.1|localhost):/);
  const { stores } = await collections();
  await stores.updateMany({ $or: [{ planTier: "founding" }, { foundingSpot: { $gte: 1 } }] }, { $set: { planTier: "trial" }, $unset: { foundingSpot: "" } });
});

async function fill(count: number, overrides: Partial<StoreDoc> = {}) {
  for (let spot = 1; spot <= count; spot += 1) await seedStore({ planTier: "founding", foundingSpot: spot, foundingEndsAt: inDays(90), ...overrides });
}

async function signup(email = `${randomUUID()}@example.com`) {
  const owner = randomUUID();
  expect(await createDraftStore(owner, `u${randomUUID().slice(0, 8)}`, email)).toBe("created");
  const { stores } = await collections();
  const doc = await stores.findOne({ ownerId: owner });
  if (!doc) throw new Error("The store was not created.");
  return { owner, email, doc };
}

async function founding() {
  const { stores } = await collections();
  return stores.find({ planTier: "founding" }).toArray();
}

async function reload(id: string) {
  const { stores } = await collections();
  const doc = await stores.findOne({ _id: id });
  if (!doc) throw new Error("The store is gone.");
  return doc;
}

describe("the limit of 10", () => {
  it.each([2, 5])("holds when %i people sign up together for the last spot", async (together) => {
    await fill(FOUNDING_SPOTS - 1);
    const made = await Promise.all(Array.from({ length: together }, () => signup()));
    expect(made.filter((item) => item.doc.planTier === "founding")).toHaveLength(1);
    expect(made.filter((item) => item.doc.planTier === "trial")).toHaveLength(together - 1);
    expect(await founding()).toHaveLength(FOUNDING_SPOTS);
  });

  it("gives 14 people at once exactly 10 different spots, and the others a trial", async () => {
    const made = await Promise.all(Array.from({ length: 14 }, () => signup()));
    const spots = made.flatMap((item) => (item.doc.foundingSpot ? [item.doc.foundingSpot] : [])).sort((a, b) => a - b);
    expect(spots).toEqual(Array.from({ length: FOUNDING_SPOTS }, (_, index) => index + 1));
    expect(made.filter((item) => item.doc.planTier === "trial" && !item.doc.foundingEndsAt)).toHaveLength(4);
  });

  it("holds when signups, the admin panel and the script all want the last spot", async () => {
    await fill(FOUNDING_SPOTS - 1);
    const { stores } = await collections();
    const [one, two] = [await seedStore({ planTier: "trial" }), await seedStore({ planTier: "trial" })];
    const until = foundingEndFrom(new Date());
    await Promise.all([signup(), signup(), grantFounding(one._id, 6), script.grantSpot(stores, two._id, until, new Date())]);
    expect(await founding()).toHaveLength(FOUNDING_SPOTS);
  });

  it("never gives one store two spots when it is granted twice at once", async () => {
    const store = await seedStore({ planTier: "trial" });
    const results = await Promise.all([grantFounding(store._id, 6), grantFounding(store._id, 6)]);
    expect(results.every((result) => result instanceof Date)).toBe(true);
    expect((await foundingUse()).taken).toEqual([1]);
  });

  it("is enforced by the database itself", async () => {
    await seedStore({ planTier: "founding", foundingSpot: 3 });
    await expect(seedStore({ planTier: "founding", foundingSpot: 3 })).rejects.toMatchObject({ code: 11000 });
  });
});

describe("a used spot never opens again", () => {
  it("stays used after the account is deleted, and the same inbox gets nothing new", async () => {
    await fill(FOUNDING_SPOTS - 1);
    const last = await signup();
    expect(last.doc.foundingSpot).toBe(FOUNDING_SPOTS);
    expect(await isReturningAccount(last.email)).toBe(false);
    await prepareAccountDeletion({ id: last.owner, email: last.email });

    expect((await reload(last.doc._id)).foundingSpot).toBe(FOUNDING_SPOTS);
    expect((await signup()).doc.planTier).toBe("trial");
    expect(await isReturningAccount(last.email)).toBe(true);
    expect(storeAccess((await signup(last.email)).doc).state).toBe("paused");
  });

  it("gives a returning creator no spot while spots are free", async () => {
    const first = await signup();
    await prepareAccountDeletion({ id: first.owner, email: first.email });
    const again = await signup(first.email);
    expect(again.doc).toMatchObject({ planTier: "trial" });
    expect(again.doc.foundingSpot).toBeUndefined();
  });

  it("stays used after the free period ends, in the app, the script and on the website", async () => {
    await fill(FOUNDING_SPOTS, { foundingEndsAt: inDays(-1) });
    const { stores } = await collections();
    expect((await signup()).doc.planTier).toBe("trial");
    expect(script.nextSpot(await script.foundingUse(stores))).toBeNull();
    expect(await foundingOpenNow()).toBe(false);
    expect(await getFoundingStatus()).toMatchObject({ claimed: FOUNDING_SPOTS, remaining: 0, isOpen: false });
  });
});

describe("admin grants", () => {
  it("use a spot, and are refused when none is left, in the panel and in the script", async () => {
    await fill(FOUNDING_SPOTS - 1);
    const { stores } = await collections();
    const [first, second] = [await seedStore({ planTier: "trial" }), await seedStore({ planTier: "trial" })];
    expect(await grantFounding(first._id, 6)).toBeInstanceOf(Date);
    expect((await reload(first._id)).foundingSpot).toBe(FOUNDING_SPOTS);
    expect(await grantFounding(second._id, 6)).toBe("full");
    expect(await script.grantSpot(stores, second._id, inDays(90), new Date())).toBe("full");
    expect(await reload(second._id)).toMatchObject({ planTier: "trial" });
  });

  it("change a founding store's date without a new spot, also when full or ended", async () => {
    await fill(FOUNDING_SPOTS, { foundingEndsAt: inDays(-1) });
    const { stores } = await collections();
    const [one, two] = await founding();
    const until = await grantFounding(one!._id, 3);
    expect(await reload(one!._id)).toMatchObject({ foundingSpot: one!.foundingSpot, foundingEndsAt: until });
    expect(await script.grantSpot(stores, two!._id, inDays(30), new Date())).toBe("granted");
    expect((await reload(two!._id)).foundingSpot).toBe(two!.foundingSpot);
  });

  it("never touch a deleted or unknown store", async () => {
    const gone = await seedStore({ planTier: "trial", deletedAt: new Date() });
    expect(await grantFounding(gone._id, 6)).toBeNull();
    expect(await grantFounding(randomUUID(), 6)).toBeNull();
    expect(await founding()).toHaveLength(0);
  });

  it("really shorten a new signup, and an older one whose trial had the same date", async () => {
    const { stores } = await collections();
    const now = new Date();
    const later = new Date(now.getTime() + 60 * DAY);
    const fresh = (await signup()).doc;
    await grantFounding(fresh._id, 1, now);
    expect(storeAccess(await reload(fresh._id), later).state).toBe("paused");

    const end = inDays(180);
    const month = foundingEndFrom(now, 1);
    const [byApp, byScript] = [await seedStore({ planTier: "founding", foundingEndsAt: end, trialEndsAt: end }), await seedStore({ planTier: "founding", foundingEndsAt: end, trialEndsAt: end })];
    await grantFounding(byApp._id, 1, now);
    await script.grantSpot(stores, byScript._id, month, now);
    for (const store of [byApp, byScript]) expect(await reload(store._id)).toMatchObject({ foundingEndsAt: month, trialEndsAt: month });

    // An admin extended this trial separately, so it stays.
    const extended = inDays(200);
    const kept = await seedStore({ planTier: "founding", foundingEndsAt: end, trialEndsAt: extended });
    await grantFounding(kept._id, 1, now);
    expect((await reload(kept._id)).trialEndsAt).toEqual(extended);
  });

  it("add extra trial days after the founding period", async () => {
    const store = (await signup()).doc;
    const until = await extendTrial(store._id, 10);
    expect(until).toEqual(new Date(store.foundingEndsAt!.getTime() + 10 * DAY));
    expect(storeAccess(await reload(store._id), new Date(store.foundingEndsAt!.getTime() + 5 * DAY)).state).toBe("trial");
  });
});

describe("founding stores from before D-143", () => {
  const old = (overrides: Partial<StoreDoc> = {}) => seedStore({ planTier: "founding", foundingEndsAt: inDays(90), ...overrides });

  it("count as used spots before the migration, deleted ones too", async () => {
    await fill(FOUNDING_SPOTS - 3);
    await old();
    await old({ deletedAt: new Date() });
    const made = await Promise.all([signup(), signup(), signup()]);
    expect(made.filter((item) => item.doc.planTier === "founding")).toHaveLength(1);
    expect(await founding()).toHaveLength(FOUNDING_SPOTS);
  });

  it("get their numbers: a check writes nothing, applying works, and running again changes nothing", async () => {
    const { stores } = await collections();
    await fill(2);
    const first = await old({ createdAt: new Date("2026-11-01") });
    const second = await old({ createdAt: new Date("2026-11-02"), deletedAt: new Date() });

    expect(await script.numberOldStores(stores, { apply: false })).toMatchObject({ status: "checked", total: 4, waiting: 2, written: 0 });
    expect((await reload(first._id)).foundingSpot).toBeUndefined();

    const before = await reload(first._id);
    expect(await script.numberOldStores(stores, { apply: true })).toMatchObject({ status: "applied", written: 2 });
    expect(await reload(first._id)).toEqual({ ...before, foundingSpot: 9 });
    expect((await reload(second._id)).foundingSpot).toBe(10);

    expect(await script.numberOldStores(stores, { apply: true })).toMatchObject({ status: "applied", waiting: 0, written: 0 });
    expect((await signup()).doc.foundingSpot).toBe(3);
  });

  it("keep the limit when people sign up while the migration runs", async () => {
    const { stores } = await collections();
    for (let index = 0; index < 4; index += 1) await old();
    const [result] = await Promise.all([script.numberOldStores(stores, { apply: true }), ...Array.from({ length: 9 }, () => signup())]);
    expect(result).toMatchObject({ status: "applied", written: 4 });
    const spots = (await founding()).map((store) => store.foundingSpot);
    expect(new Set(spots).size).toBe(FOUNDING_SPOTS);
    expect(spots).toHaveLength(FOUNDING_SPOTS);
  });

  it("write nothing when there are more stores than spots", async () => {
    const { stores } = await collections();
    await fill(FOUNDING_SPOTS - 1);
    const extra = [await old(), await old()];
    expect(await script.numberOldStores(stores, { apply: true })).toMatchObject({ status: "too_many", total: 11, written: 0 });
    for (const store of extra) expect((await reload(store._id)).foundingSpot).toBeUndefined();
  });
});

describe("the scripts", () => {
  it("use the app's limit, rule and index", async () => {
    const { stores } = await collections();
    expect(script.FOUNDING_SPOTS).toBe(FOUNDING_SPOTS);
    expect(await script.hasSpotIndex(stores)).toBe(true);
    for (const use of [{ taken: [], unnumbered: 0 }, { taken: [1, 2, 4], unnumbered: 3 }, { taken: [9, 10], unnumbered: 1 }, { taken: [1, 2, 3, 4, 5, 6, 7, 8], unnumbered: 2 }]) {
      expect(script.nextSpot(use)).toBe(nextFoundingSpot(use));
    }
  });

  it("write nothing without the index", async () => {
    const writes = vi.fn();
    const fake = {
      indexes: async () => [{ name: "_id_" }],
      findOne: async () => null,
      find: () => ({ sort: () => ({ toArray: async () => [{ _id: "a", slug: "maya" }] }), toArray: async () => [{ _id: "a" }] }),
      updateOne: writes,
    };
    expect(await script.numberOldStores(fake, { apply: true })).toMatchObject({ status: "no_index", written: 0 });
    expect(await script.grantSpot(fake, "a", inDays(30), new Date())).toBe("no_index");
    expect(writes).not.toHaveBeenCalled();
  });
});
