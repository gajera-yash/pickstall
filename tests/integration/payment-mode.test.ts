import { randomUUID } from "node:crypto";

import { beforeEach, describe, expect, it, vi } from "vitest";

// Test sales leave every total once payments are live (D-141), on a real MongoDB: the filter and
// `isCountedOrder` must agree, and real sales, free orders and other stores are never touched.

const mode = vi.hoisted(() => ({ live: false }));
vi.mock("@/lib/payments/test-account", async () => ({ ...(await vi.importActual<object>("@/lib/payments/test-account")), liveKey: () => mode.live }));

import { affiliateTotals, recordAffiliatePayout } from "@/lib/affiliates/queries";
import { collections, type OrderDoc } from "@/lib/db/collections";
import { findCustomerDetail, incomeStats, listCustomers, listOrders, salesBySource } from "@/lib/orders/creator-queries";
import { countedOrders, isCountedOrder } from "@/lib/payments/mode";
import { salesByProduct } from "@/lib/products/stats";

import { seedOrder, seedProduct, seedStore } from "./fixtures";

beforeEach(() => {
  mode.live = false;
});

const CASES: { name: string; real: boolean; order: Partial<OrderDoc> }[] = [
  { name: "stripe-test", real: false, order: { provider: "stripe", testMode: true, providerSessionId: "cs_test_" } },
  { name: "stripe-live", real: true, order: { provider: "stripe", testMode: false, providerSessionId: "cs_live_" } },
  { name: "old-stripe-test", real: false, order: { provider: "stripe", providerSessionId: "cs_test_" } },
  { name: "old-stripe-live", real: true, order: { provider: "stripe", providerSessionId: "cs_live_" } },
  { name: "paypal-sandbox", real: false, order: { provider: "paypal", testMode: true, providerSessionId: "PP" } },
  { name: "paypal-live", real: true, order: { provider: "paypal", testMode: false, providerSessionId: "PP" } },
  { name: "old-paypal", real: false, order: { provider: "paypal", providerSessionId: "PP" } },
  { name: "mock", real: false, order: { provider: "mock", providerSessionId: "mock_" } },
];

async function shop() {
  const store = await seedStore();
  const product = await seedProduct(store._id);
  const affiliateId = randomUUID();
  for (const { name, order } of CASES) {
    await seedOrder(product, {
      ...order,
      providerSessionId: `${order.providerSessionId}${randomUUID()}`,
      buyerEmail: `${name}@example.com`,
      totalCents: 1000,
      status: "paid",
      paidAt: new Date(),
      affiliate: { affiliateId, code: "qa", commissionPercent: 10 },
    });
  }
  await seedOrder(product, { provider: "free", providerSessionId: null, buyerEmail: "free@example.com", totalCents: 0, status: "paid", paidAt: new Date() });
  return { store, product, affiliateId };
}

const real = CASES.filter((item) => item.real).length;

describe("test sales in totals", () => {
  it("count while every key is a test key, and are gone from every total once live", async () => {
    const { store, product, affiliateId } = await shop();
    const totals = async () => ({
      income: (await incomeStats(store._id, "usd", 30)).series.revenueCents.reduce((sum, cents) => sum + cents, 0),
      paidOrders: (await incomeStats(store._id, "usd", 30)).totalPaidOrders,
      sources: (await salesBySource(store._id, "usd", 30)).reduce((sum, row) => sum + row.revenueCents, 0),
      product: (await salesByProduct(store._id)).get(product._id)?.revenueCents,
      customers: (await listCustomers(store._id)).customers.length,
      commission: (await affiliateTotals(store._id, "usd")).get(affiliateId)?.commissionCents,
    });

    const all = CASES.length;
    expect(await totals()).toEqual({ income: all * 1000, paidOrders: all + 1, sources: all * 1000, product: all * 1000, customers: all + 1, commission: all * 100 });
    mode.live = true;
    // The free order is not test money, so it still counts as an order and a customer.
    expect(await totals()).toEqual({ income: real * 1000, paidOrders: real + 1, sources: real * 1000, product: real * 1000, customers: real + 1, commission: real * 100 });
  });

  it("stay in the order list, marked as test, and the filter agrees with isCountedOrder", async () => {
    const { store } = await shop();
    const { orders } = await collections();
    for (const live of [false, true]) {
      mode.live = live;
      const every = await orders.find({ storeId: store._id }).toArray();
      const matched = await orders.find({ storeId: store._id, ...countedOrders() }).toArray();
      expect(matched.map((order) => order._id).sort()).toEqual(every.filter(isCountedOrder).map((order) => order._id).sort());
    }
    const listed = (await listOrders(store._id, { limit: 50 })).orders;
    expect(listed).toHaveLength(CASES.length + 1);
    for (const { name, real: isReal } of CASES) expect(listed.find((order) => order.buyerEmail === `${name}@example.com`)).toMatchObject({ test: !isReal, counted: isReal });
    const test = listed.find((order) => order.buyerEmail === "paypal-sandbox@example.com");
    expect(await findCustomerDetail(store._id, test?.id ?? "")).toBeNull();
  });

  it("do not let a payment recorded in test mode lower what is owed on real sales", async () => {
    const { store, affiliateId } = await shop();
    const { affiliates } = await collections();
    const code = `qa${randomUUID().slice(0, 6)}`;
    await affiliates.insertOne({ _id: affiliateId, storeId: store._id, name: "QA", email: null, code, codeKey: code, commissionPercent: 10, active: true, createdAt: new Date(), updatedAt: new Date() });
    const pay = (amountCents: number) => recordAffiliatePayout(store._id, affiliateId, { amountCents, currency: "usd", note: null });
    const paid = async () => (await affiliateTotals(store._id, "usd")).get(affiliateId)?.paidCents;

    expect(await pay(500)).toBe(true);
    expect(await paid()).toBe(500);
    mode.live = true;
    expect(await paid()).toBe(0);
    expect(await pay(200)).toBe(true);
    expect(await paid()).toBe(200);
  });
});
