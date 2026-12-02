import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

// D-147 on a real MongoDB: a Reviews section shows only this store's published reviews with text,
// for products on sale, and only when the page has the section.

import { collections, type ReviewDoc } from "@/lib/db/collections";
import { listStoreReviews } from "@/lib/reviews/public";
import { reviewsForPage } from "@/lib/stores/public";

import { seedProduct, seedStore } from "./fixtures";

async function seedReview(storeId: string, productId: string, extra: Partial<ReviewDoc> = {}) {
  const { reviews } = await collections();
  const doc = { _id: randomUUID(), storeId, productId, buyerKey: randomUUID(), buyerName: "Asha P.", rating: 5, text: "Great", status: "published", createdAt: new Date(), updatedAt: new Date(), ...extra } as ReviewDoc;
  await reviews.insertOne(doc);
  return doc;
}

const section = [{ id: "revi0001", type: "reviews" as const }];

describe("store reviews for the Reviews section", () => {
  it("are this store's published reviews with text, newest first, without private fields", async () => {
    const store = await seedStore();
    const product = await seedProduct(store._id);
    const older = await seedReview(store._id, product._id, { createdAt: new Date(Date.now() - 60_000), text: "Older" });
    const newer = await seedReview(store._id, product._id, { text: "Newer" });
    await seedReview(store._id, product._id, { status: "hidden", text: "Hidden" });
    await seedReview(store._id, product._id, { text: null });
    const other = await seedStore();
    await seedReview(other._id, (await seedProduct(other._id))._id, { text: "Other store" });

    const reviews = await listStoreReviews(store._id, 10);
    expect(reviews.map((review) => review.text)).toEqual(["Newer", "Older"]);
    expect(reviews[0]).toEqual({ id: newer._id, productId: product._id, buyerName: "Asha P.", rating: 5, text: "Newer", createdAt: newer.createdAt });
    expect(Object.keys(reviews[1]!).sort()).toEqual(["buyerName", "createdAt", "id", "productId", "rating", "text"]);
    expect(older._id).toBe(reviews[1]!.id);
  });

  it("are loaded only with a Reviews section, and only for products on sale", async () => {
    const store = await seedStore();
    const onSale = await seedProduct(store._id);
    const gone = await seedProduct(store._id);
    await seedReview(store._id, onSale._id, { text: "Keep" });
    await seedReview(store._id, gone._id, { text: "Drop" });
    expect(await reviewsForPage(store._id, [], [onSale._id])).toEqual([]);
    expect((await reviewsForPage(store._id, section, [onSale._id])).map((review) => review.text)).toEqual(["Keep"]);
  });
});
