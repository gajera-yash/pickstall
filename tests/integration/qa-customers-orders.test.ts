import { describe, expect, it } from "vitest";

// QA #58 and #70 on a real MongoDB: the order tabs count what the list shows, and a customer keeps
// the name of their first order. Every query stays inside the store.

import type { OrderDoc, ProductDoc } from "@/lib/db/collections";
import { countOrdersByStatus, findCustomerDetail, listCustomers, listOrders } from "@/lib/orders/creator-queries";

import { seedOrder, seedProduct, seedStore } from "./fixtures";

const at = (daysAgo: number) => new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);

async function shop() {
  const store = await seedStore();
  return { store, product: await seedProduct(store._id) };
}

const buy = (product: ProductDoc, buyerName: string, buyerEmail: string, daysAgo: number, extra: Partial<OrderDoc> = {}) =>
  seedOrder(product, { buyerName, buyerEmail, status: "paid", paidAt: at(daysAgo), createdAt: at(daysAgo), totalCents: 1000, ...extra });

describe("#58: order tab counts", () => {
  it("match the search and product filter, for this store only", async () => {
    const { store, product } = await shop();
    const second = await seedProduct(store._id);
    await buy(product, "Yash Shah", "y@example.com", 1);
    await buy(second, "Asha Rao", "asha@example.com", 2);
    await buy(product, "Asha Rao", "asha@example.com", 3, { status: "failed", paidAt: null });
    const other = await shop();
    await buy(other.product, "Yash Other", "yash@other.com", 1);

    expect(await countOrdersByStatus(store._id)).toEqual({ paid: 2, pending: 0, refunded: 0, failed: 1 });
    expect(await countOrdersByStatus(store._id, { q: "yash" })).toEqual({ paid: 1, pending: 0, refunded: 0, failed: 0 });
    expect(await countOrdersByStatus(store._id, { product: product._id })).toEqual({ paid: 1, pending: 0, refunded: 0, failed: 1 });
    expect(await countOrdersByStatus(store._id, { q: "asha", product: second._id })).toEqual({ paid: 1, pending: 0, refunded: 0, failed: 0 });
    // Text is matched as text, never as a pattern.
    expect((await countOrdersByStatus(store._id, { q: ".*" })).paid).toBe(0);

    for (const filters of [{ q: "asha" }, { product: product._id }, { q: "yash", product: product._id }]) {
      const counts = await countOrdersByStatus(store._id, filters);
      const shown = (await listOrders(store._id, { ...filters, limit: 50 })).orders.length;
      expect(Object.values(counts).reduce((sum, count) => sum + count, 0)).toBe(shown);
    }
  });

  it("stay the same for every open tab", async () => {
    const { store, product } = await shop();
    await buy(product, "Yash", "y@example.com", 1);
    const filters = { status: "failed" as const, q: "yash" };
    expect((await countOrdersByStatus(store._id, filters)).paid).toBe(1);
  });
});

describe("#70: the customer's name", () => {
  async function renamed() {
    const { store, product } = await shop();
    const first = await buy(product, "Jetal", "same@example.com", 5);
    const latest = await buy(product, "QA Retest 19", "same@example.com", 1, { totalCents: 0, provider: "free" });
    return { store, product, first, latest };
  }

  it("is the one from their first order, and the others are shown too", async () => {
    const { store, first, latest } = await renamed();
    expect((await listCustomers(store._id)).customers).toMatchObject([{ name: "Jetal", orderCount: 2, totals: [{ currency: "usd", cents: 1000 }] }]);
    for (const order of [first, latest]) {
      expect(await findCustomerDetail(store._id, order._id)).toMatchObject({ name: "Jetal", otherNames: ["QA Retest 19"], orderCount: 2 });
    }
  });

  it("has no other names when they always used the same one", async () => {
    const { store, product } = await shop();
    const order = await buy(product, "Asha", "asha@example.com", 2);
    await buy(product, "Asha", "asha@example.com", 1);
    expect((await findCustomerDetail(store._id, order._id))?.otherNames).toEqual([]);
  });

  it("is found by any name or the email, with the whole customer's numbers", async () => {
    const { store, product } = await renamed();
    await buy(product, "Someone Else", "else@example.com", 2);
    for (const q of ["jetal", "retest", "SAME@"]) {
      const { customers } = await listCustomers(store._id, { q });
      expect([q, customers.map(({ name, orderCount, totals }) => ({ name, orderCount, totals }))]).toEqual([q, [{ name: "Jetal", orderCount: 2, totals: [{ currency: "usd", cents: 1000 }] }]]);
    }
    expect((await listCustomers(store._id, { q: ".*" })).customers).toEqual([]);
  });

  it("never mixes in another store's orders by the same buyer", async () => {
    const mine = await renamed();
    const other = await shop();
    const theirs = await buy(other.product, "Private Name", "same@example.com", 30);
    expect((await listCustomers(mine.store._id, { q: "private" })).customers).toEqual([]);
    expect(await findCustomerDetail(mine.store._id, mine.latest._id)).toMatchObject({ name: "Jetal", otherNames: ["QA Retest 19"], orderCount: 2 });
    expect(await findCustomerDetail(mine.store._id, theirs._id)).toBeNull();
    expect(await findCustomerDetail(other.store._id, theirs._id)).toMatchObject({ name: "Private Name", otherNames: [], orderCount: 1 });
  });
});
