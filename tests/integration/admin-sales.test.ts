import { beforeEach, describe, expect, it, vi } from "vitest";

// D-153 on a real MongoDB: the admin's money. Net of refunds, free orders apart, mock orders never,
// test orders only while no provider is live, bumps counted once, and approximate USD totals.

const mocks = vi.hoisted(() => ({ live: false, rates: { inr: 0.012, eur: 1.1 } as Record<string, number> }));
vi.mock("@/lib/payments/paypal-config", async (original) => ({
  ...(await original<typeof import("@/lib/payments/paypal-config")>()),
  paypalMode: () => (mocks.live ? "live" : "sandbox"),
}));
// No network in tests: fixed reference rates to USD; an unknown currency has no rate.
vi.mock("@/lib/exchange/rates", () => ({
  getExchangeRate: async (from: string, to: string) => (mocks.rates[from] && to === "usd" ? { from, to, rate: mocks.rates[from], date: new Date().toISOString().slice(0, 10) } : null),
}));

import { ordersCsv } from "@/lib/admin/csv";
import { adminCreatorList, adminListProducts, adminOrderList, adminOrdersForExport, adminOverview, adminStoreDetail } from "@/lib/admin/queries";
import { adminSalesSummary, approxUsd } from "@/lib/admin/sales";
import { parseCreatorFilters } from "@/lib/admin/sales-rules";
import type { OrderDoc, ProductDoc } from "@/lib/db/collections";

import { seedOrder, seedProduct, seedStore } from "./fixtures";

const DAY = 24 * 60 * 60 * 1000;
const now = new Date();
const daysAgo = (days: number) => new Date(now.getTime() - days * DAY);
const sale = (product: ProductDoc, overrides: Partial<OrderDoc> = {}) => seedOrder(product, { provider: "paypal", testMode: true, providerSessionId: null, ...overrides });

beforeEach(() => {
  mocks.live = false;
});

describe("admin sales", () => {
  it("take refunds off, keep free orders apart, and never count mock, bump, pending or failed orders", async () => {
    const store = await seedStore({ name: "Net store" });
    const product = await seedProduct(store._id, { priceCents: 10000 });
    await sale(product, { totalCents: 10000 });
    await sale(product, { totalCents: 10000, amountRefundedCents: 2500 }); // partly refunded, still paid
    await sale(product, { totalCents: 10000, status: "refunded", amountRefundedCents: 10000 });
    await sale(product, { totalCents: 10000, status: "refunded" }); // old full refund without an amount
    await sale(product, { totalCents: 0, provider: "free", testMode: false }); // free signup
    await seedOrder(product, { totalCents: 99999 }); // mock (development)
    await sale(product, { totalCents: 777, bumpOf: "main-order" } as Partial<OrderDoc>);
    await sale(product, { totalCents: 5000, status: "pending", paidAt: undefined });
    await sale(product, { totalCents: 5000, status: "failed", paidAt: undefined });

    const detail = await adminStoreDetail(store._id);
    expect(detail?.orders).toMatchObject({ paid: 4, free: 1, sales: [{ currency: "usd", cents: 17500 }], refunds: [{ currency: "usd", cents: 22500 }] });

    const summary = await adminSalesSummary(30, now);
    expect(summary.testMode).toBe(true);
    expect(summary.current).toMatchObject({ orders: 4, freeOrders: 1, netUsd: { cents: 17500, complete: true } });
    expect(summary.current.sales).toEqual([{ currency: "usd", grossCents: 40000, refundedCents: 22500, netCents: 17500, orders: 4 }]);
    const overview = await adminOverview(now);
    expect([overview.orders30, overview.freeOrders30, overview.sales30, overview.refundsAll]).toEqual([4, 1, [{ currency: "usd", cents: 17500 }], [{ currency: "usd", cents: 22500 }]]);
  });

  it("drop test orders once a provider is live, and keep real ones", async () => {
    const store = await seedStore();
    const product = await seedProduct(store._id, { priceCents: 3000 });
    await sale(product, { totalCents: 3000, testMode: true });
    await sale(product, { totalCents: 3000, testMode: false });
    expect((await adminStoreDetail(store._id))?.orders.paid).toBe(2);
    mocks.live = true;
    expect((await adminStoreDetail(store._id))?.orders).toMatchObject({ paid: 1, sales: [{ currency: "usd", cents: 3000 }] });
    expect((await adminSalesSummary(30, now)).testMode).toBe(false);
  });

  it("keep each currency, and add them up only as approximate USD", async () => {
    expect(await approxUsd([{ currency: "usd", cents: 1000 }, { currency: "inr", cents: 100000 }])).toEqual({ cents: 2200, complete: true });
    // No rate: left out, and the total says it is incomplete.
    expect(await approxUsd([{ currency: "usd", cents: 1000 }, { currency: "jpy", cents: 500 }])).toEqual({ cents: 1000, complete: false });
  });

  it("compare a period with the one before, and rank the top creators and products", async () => {
    const big = await seedStore({ name: "Big seller" });
    const small = await seedStore({ name: "Small seller" });
    const bigProduct = await seedProduct(big._id, { title: "Big course", priceCents: 500000 });
    const smallProduct = await seedProduct(small._id, { title: "Small guide", priceCents: 2000 });
    await sale(bigProduct, { totalCents: 500000, currency: "inr", paidAt: daysAgo(2) }); // ≈ $60
    await sale(smallProduct, { totalCents: 2000, paidAt: daysAgo(3) });
    await sale(smallProduct, { totalCents: 2000, paidAt: daysAgo(10) }); // the week before

    const week = await adminSalesSummary(7, now);
    // Other tests in this file sold too; only this test's two stores are compared here.
    const ours = week.topCreators.filter((row) => row.storeId === big._id || row.storeId === small._id);
    expect(ours.map((row) => [row.name, row.netUsd, row.orders])).toEqual([
      ["Big seller", 6000, 1],
      ["Small seller", 2000, 1],
    ]);
    expect(week.topProducts.find((row) => row.title === "Big course")).toMatchObject({ storeSlug: big.slug, netUsd: 6000 });
    expect(week.previous.sales.find((row) => row.currency === "usd")?.netCents).toBeGreaterThanOrEqual(2000);
  });
});

describe("admin lists", () => {
  it("filter creators by plan state and sort them by sales, with sales, orders and products", async () => {
    const trial = await seedStore({ name: "Trial filter store", trialEndsAt: new Date(now.getTime() + 5 * DAY) });
    const paused = await seedStore({ name: "Paused filter store", trialEndsAt: daysAgo(1), isPublished: false });
    const product = await seedProduct(paused._id, { priceCents: 9000 });
    await seedProduct(paused._id);
    await sale(product, { totalCents: 9000 });

    const pausedOnly = await adminCreatorList(parseCreatorFilters({ state: "paused", q: "filter store" }));
    expect(pausedOnly.rows.map((row) => row.name)).toEqual(["Paused filter store"]);
    expect(pausedOnly.rows[0]).toMatchObject({ orders: 1, products: 2, sales: [{ currency: "usd", cents: 9000 }] });
    expect((await adminCreatorList(parseCreatorFilters({ live: "live", q: "filter store" }))).rows.map((row) => row.id)).toEqual([trial._id]);
    const bySales = await adminCreatorList(parseCreatorFilters({ sort: "sales", q: "filter store" }));
    expect(bySales.rows.map((row) => row.name)).toEqual(["Paused filter store", "Trial filter store"]);
  });

  it("filter orders by status, provider, test or real, and days, with totals and a CSV", async () => {
    const store = await seedStore();
    const product = await seedProduct(store._id, { title: "=HYPERLINK(\"x\")", priceCents: 4000 });
    const real = await sale(product, { totalCents: 4000, testMode: false, buyerEmail: "real@example.com", createdAt: daysAgo(1) });
    await sale(product, { totalCents: 4000, testMode: true, buyerEmail: "test@example.com", createdAt: daysAgo(1) });
    await sale(product, { totalCents: 4000, status: "refunded", amountRefundedCents: 4000, testMode: false, createdAt: daysAgo(40) });

    const realOnly = await adminOrderList({ q: product.title, mode: "live" });
    expect(realOnly.matched).toBe(2);
    const recent = await adminOrderList({ q: product.title, from: daysAgo(5).toISOString().slice(0, 10) });
    expect(recent).toMatchObject({ matched: 2, sales: [{ netCents: 8000, orders: 2 }] });
    const refunded = await adminOrderList({ q: product.title, status: "refunded" });
    expect(refunded).toMatchObject({ matched: 1, sales: [{ grossCents: 4000, refundedCents: 4000, netCents: 0 }] });
    expect((await adminOrderList({ q: "real@example.com", provider: "paypal", mode: "live" })).rows.map((row) => row.id)).toEqual([real._id]);
    expect((await adminOrderList({ q: product.title, provider: "stripe" })).matched).toBe(0);

    const csv = ordersCsv(await adminOrdersForExport({ q: product.title, mode: "test" }));
    expect(csv).toContain("test@example.com");
    expect(csv).not.toContain("real@example.com");
    expect(csv).not.toMatch(/(^|,)=HYPERLINK/m);
  });

  it("show products with the price buyers pay now, by type and status, and how often they sold", async () => {
    const store = await seedStore({ currency: "eur" });
    const onSale = await seedProduct(store._id, { title: "Sale pack zz", priceCents: 5000, salePriceCents: 3000 });
    await seedProduct(store._id, { title: "Draft course zz", type: "course", status: "draft" });
    await sale(onSale, { totalCents: 3000, currency: "eur" });
    await sale(onSale, { totalCents: 0, provider: "free", testMode: false, currency: "eur" });
    await seedOrder(onSale, { totalCents: 3000, currency: "eur" }); // mock: not counted

    const [row] = await adminListProducts({ q: "Sale pack zz" });
    expect(row).toMatchObject({ priceCents: 5000, salePriceCents: 3000, effectiveCents: 3000, currency: "eur", sold: 2 });
    expect((await adminListProducts({ q: "zz", type: "course" })).map((product) => product.title)).toEqual(["Draft course zz"]);
    expect((await adminListProducts({ q: "zz", status: "published" })).map((product) => product.title)).toEqual(["Sale pack zz"]);
  });
});
