import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

// D-146 on a real MongoDB: the currency stays locked after products are deleted, and a customer's
// money is never added up across currencies. Every query stays inside the store.

import { collections, type CouponDoc } from "@/lib/db/collections";
import { findCustomerDetail, listCustomers } from "@/lib/orders/creator-queries";
import { deleteProduct } from "@/lib/products/queries";
import { isCurrencyLocked } from "@/lib/stores/currency-lock";

import { seedOrder, seedProduct, seedStore } from "./fixtures";

async function seedCoupon(storeId: string, kind: CouponDoc["kind"]) {
  const { coupons } = await collections();
  const code = randomUUID().slice(0, 8).toUpperCase();
  await coupons.insertOne({
    _id: randomUUID(),
    storeId,
    code,
    codeKey: code,
    kind,
    percentOff: kind === "percent" ? 10 : null,
    amountOffCents: kind === "amount" ? 500 : null,
    productIds: null,
    maxRedemptions: null,
    redemptionCount: 0,
    oncePerEmail: false,
    expiresAt: null,
    active: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}

describe("the currency lock", () => {
  it("is open for a new store, whatever other stores have", async () => {
    const store = await seedStore();
    const other = await seedStore();
    await seedOrder(await seedProduct(other._id));
    await seedCoupon(other._id, "amount");
    expect(await isCurrencyLocked(store._id)).toBe(false);
    expect(await isCurrencyLocked(other._id)).toBe(true);
  });

  it("locks with any product, archived ones too, and opens when one that never sold is deleted", async () => {
    const store = await seedStore();
    const product = await seedProduct(store._id, { status: "archived" });
    expect(await isCurrencyLocked(store._id)).toBe(true);
    expect(await deleteProduct(store._id, product._id)).toBe("deleted");
    expect(await isCurrencyLocked(store._id)).toBe(false);
  });

  it("stays locked after a product that has orders is deleted", async () => {
    const store = await seedStore();
    const product = await seedProduct(store._id);
    await seedOrder(product);
    expect(await deleteProduct(store._id, product._id)).toBe("hidden");
    expect(await isCurrencyLocked(store._id)).toBe(true);
    // The order alone is enough.
    const { products } = await collections();
    await products.deleteOne({ _id: product._id });
    expect(await isCurrencyLocked(store._id)).toBe(true);
  });

  it("locks with a fixed-amount coupon, not with a percentage", async () => {
    const store = await seedStore();
    await seedCoupon(store._id, "percent");
    expect(await isCurrencyLocked(store._id)).toBe(false);
    await seedCoupon(store._id, "amount");
    expect(await isCurrencyLocked(store._id)).toBe(true);
  });
});

describe("a customer's totals", () => {
  it("are kept per currency, newest order's currency first, for this store only", async () => {
    const store = await seedStore({ currency: "inr" });
    const product = await seedProduct(store._id);
    const buy = (currency: string, totalCents: number, daysAgo: number) => {
      const paidAt = new Date(Date.now() - daysAgo * 86_400_000);
      return seedOrder(product, { buyerEmail: "asha@example.com", status: "paid", currency, totalCents, paidAt, createdAt: paidAt });
    };
    const first = await buy("usd", 10000, 3);
    await buy("inr", 5000, 2);
    await buy("inr", 2500, 1);
    const other = await seedProduct((await seedStore())._id);
    await seedOrder(other, { buyerEmail: "asha@example.com", status: "paid", currency: "eur", totalCents: 999, paidAt: new Date() });

    const totals = [{ currency: "inr", cents: 7500 }, { currency: "usd", cents: 10000 }];
    expect((await listCustomers(store._id)).customers).toMatchObject([{ orderCount: 3, totals }]);
    expect((await findCustomerDetail(store._id, first._id))?.totals).toEqual(totals);
  });
});
