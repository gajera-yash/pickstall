import "server-only";

import type { Filter } from "mongodb";

import { CURRENCIES, type Currency } from "@/lib/config";
import { collections, type OrderDoc } from "@/lib/db/collections";
import { getExchangeRate } from "@/lib/exchange/rates";
import { convertAmount } from "@/lib/exchange/rules";
import { countedOrders, paymentsLive } from "@/lib/payments/mode";
import type { AdminPeriod, CurrencySales } from "@/lib/admin/sales-rules";

// Creators' sales for the admin (D-153), read-only. One rule everywhere in the admin:
// - a sale is a paid order with money in it (refunded orders count, with their refund taken off);
// - free orders (lead magnets, 100% coupons) are signups, not sales;
// - development-only mock orders never count; test orders follow the D-141 rule (they count only
//   while no payment provider is live, and the admin says so);
// - bump orders are part of their main order's total, so they are not counted twice.

const DAY_MS = 24 * 60 * 60 * 1000;
const NOT_BUMP = { bumpOf: { $in: [null] } };

/** Orders that may count in admin totals at all (any status). */
export function adminCountedOrders(): Filter<OrderDoc> {
  return { ...NOT_BUMP, ...countedOrders(), provider: { $ne: "mock" } };
}

/** Sales: paid or refunded orders that took money, which may count. */
export function salesMatch(): Filter<OrderDoc> {
  return { ...adminCountedOrders(), status: { $in: ["paid", "refunded"] }, totalCents: { $gt: 0 } };
}

/** Free orders: completed without a payment. */
export function freeOrdersMatch(): Filter<OrderDoc> {
  return { ...NOT_BUMP, provider: { $ne: "mock" }, status: "paid", totalCents: 0 };
}

/** True while totals include test sales (no provider is live yet). */
export function adminTestMode(): boolean {
  return !paymentsLive();
}

/** The refunded part of an order, never more than its total (old full refunds have no amount saved). */
const REFUNDED = {
  $min: ["$totalCents", { $ifNull: ["$amountRefundedCents", { $cond: [{ $eq: ["$status", "refunded"] }, "$totalCents", 0] }] }],
};

/** Gross, refunds, net and order count per `_id` key and currency. */
function salesGroup(key: Record<string, string>) {
  return { $group: { _id: { ...key, currency: "$currency" }, gross: { $sum: "$totalCents" }, refunded: { $sum: REFUNDED }, orders: { $sum: 1 } } };
}

type GroupRow<K> = { _id: K & { currency: string }; gross: number; refunded: number; orders: number };

const toSales = (row: { _id: { currency: string }; gross: number; refunded: number; orders: number }): CurrencySales => ({
  currency: row._id.currency,
  grossCents: row.gross,
  refundedCents: row.refunded,
  netCents: Math.max(0, row.gross - row.refunded),
  orders: row.orders,
});

/** Sales per currency for an extra match (a time range, a store), biggest net first. */
export async function salesByCurrency(match: Filter<OrderDoc> = {}): Promise<CurrencySales[]> {
  const { orders } = await collections();
  const rows = await orders.aggregate<GroupRow<object>>([{ $match: { $and: [salesMatch(), match] } }, salesGroup({})]).toArray();
  return rows.map(toSales).sort((a, b) => b.netCents - a.netCents);
}

const isCurrency = (value: string): value is Currency => (CURRENCIES as readonly string[]).includes(value);

/**
 * A converter to US dollars at today's reference rates (D-146 rates, cached for an hour). Only for
 * approximate totals across currencies; amounts in their own currency stay the real numbers.
 */
export async function usdConverter(currencies: string[]): Promise<(cents: number, currency: string) => number | null> {
  const unique = [...new Set(currencies.map((currency) => currency.toLowerCase()))].filter((currency) => currency !== "usd" && isCurrency(currency));
  const rates = new Map(await Promise.all(unique.map(async (currency) => [currency, await getExchangeRate(currency as Currency, "usd")] as const)));
  return (cents, currency) => {
    const code = currency.toLowerCase();
    if (code === "usd") return cents;
    const rate = rates.get(code);
    return rate ? convertAmount(cents, rate) : null;
  };
}

export type ApproxUsd = { cents: number; complete: boolean };

/** The sum of several currencies in approximate USD; `complete` is false when a rate was missing. */
export async function approxUsd(rows: { currency: string; cents: number }[]): Promise<ApproxUsd> {
  const convert = await usdConverter(rows.map((row) => row.currency));
  let cents = 0;
  let complete = true;
  for (const row of rows) {
    const usd = convert(row.cents, row.currency);
    if (usd === null) complete = false;
    else cents += usd;
  }
  return { cents, complete };
}

export type PeriodSales = {
  sales: CurrencySales[];
  /** Net sales in approximate USD. */
  netUsd: ApproxUsd;
  /** Paid orders with money in them (refunded ones included). */
  orders: number;
  freeOrders: number;
};

export type AdminSalesSummary = {
  period: AdminPeriod;
  current: PeriodSales;
  previous: PeriodSales;
  allTime: { sales: CurrencySales[]; netUsd: ApproxUsd; orders: number };
  topCreators: { storeId: string; name: string; slug: string; netUsd: number; orders: number }[];
  topProducts: { productId: string; storeSlug: string; title: string; netUsd: number; orders: number }[];
  testMode: boolean;
};

/** Sales of one period against the period before it, the all-time totals, and the top 5s. */
export async function adminSalesSummary(period: AdminPeriod, now: Date = new Date()): Promise<AdminSalesSummary> {
  const { orders, stores } = await collections();
  const start = new Date(now.getTime() - period * DAY_MS);
  const previousStart = new Date(start.getTime() - period * DAY_MS);
  const inCurrent = { paidAt: { $gte: start } };
  const inPrevious = { paidAt: { $gte: previousStart, $lt: start } };

  const [current, previous, allTime, freeCurrent, freePrevious, byStore, byProduct] = await Promise.all([
    salesByCurrency(inCurrent),
    salesByCurrency(inPrevious),
    salesByCurrency(),
    orders.countDocuments({ ...freeOrdersMatch(), ...inCurrent }),
    orders.countDocuments({ ...freeOrdersMatch(), ...inPrevious }),
    orders.aggregate<GroupRow<{ storeId: string }>>([{ $match: { $and: [salesMatch(), inCurrent] } }, salesGroup({ storeId: "$storeId" })]).toArray(),
    orders
      .aggregate<GroupRow<{ productId: string; storeId: string }> & { title: string }>([
        { $match: { $and: [salesMatch(), inCurrent] } },
        { $group: { _id: { productId: "$productId", storeId: "$storeId", currency: "$currency" }, gross: { $sum: "$totalCents" }, refunded: { $sum: REFUNDED }, orders: { $sum: 1 }, title: { $last: "$item.title" } } },
      ])
      .toArray(),
  ]);

  const convert = await usdConverter([...allTime, ...previous].map((row) => row.currency));
  const usdOf = (rows: CurrencySales[]): ApproxUsd => {
    let cents = 0;
    let complete = true;
    for (const row of rows) {
      const usd = convert(row.netCents, row.currency);
      if (usd === null) complete = false;
      else cents += usd;
    }
    return { cents, complete };
  };
  const count = (rows: CurrencySales[]) => rows.reduce((sum, row) => sum + row.orders, 0);

  // Top lists: each group's net in USD, added up per store or product.
  const rank = <K extends string>(rows: GroupRow<Record<K, string>>[], key: K) => {
    const totals = new Map<string, { netUsd: number; orders: number }>();
    for (const row of rows) {
      const sales = toSales(row);
      const id = row._id[key];
      const entry = totals.get(id) ?? { netUsd: 0, orders: 0 };
      entry.netUsd += convert(sales.netCents, sales.currency) ?? 0;
      entry.orders += sales.orders;
      totals.set(id, entry);
    }
    return [...totals.entries()].sort((a, b) => b[1].netUsd - a[1].netUsd || b[1].orders - a[1].orders).slice(0, 5);
  };
  const topStoreRows = rank(byStore, "storeId");
  const topProductRows = rank(byProduct, "productId");
  const productInfo = new Map(byProduct.map((row) => [row._id.productId, { storeId: row._id.storeId, title: row.title }]));
  const storeIds = [...new Set([...topStoreRows.map(([id]) => id), ...topProductRows.map(([id]) => productInfo.get(id)?.storeId ?? "")])].filter(Boolean);
  const storeDocs = new Map((await stores.find({ _id: { $in: storeIds } }, { projection: { name: 1, slug: 1 } }).toArray()).map((store) => [store._id, store]));

  return {
    period,
    current: { sales: current, netUsd: usdOf(current), orders: count(current), freeOrders: freeCurrent },
    previous: { sales: previous, netUsd: usdOf(previous), orders: count(previous), freeOrders: freePrevious },
    allTime: { sales: allTime, netUsd: usdOf(allTime), orders: count(allTime) },
    topCreators: topStoreRows.map(([storeId, value]) => ({ storeId, name: storeDocs.get(storeId)?.name ?? "Deleted store", slug: storeDocs.get(storeId)?.slug ?? "", ...value })),
    topProducts: topProductRows.map(([productId, value]) => {
      const info = productInfo.get(productId);
      return { productId, title: info?.title ?? "", storeSlug: storeDocs.get(info?.storeId ?? "")?.slug ?? "", ...value };
    }),
    testMode: adminTestMode(),
  };
}

/** Net sales per currency and sale count for each of these stores. */
export async function salesByStore(storeIds: string[] | null): Promise<Map<string, { sales: CurrencySales[]; orders: number }>> {
  const { orders } = await collections();
  const match = storeIds ? { storeId: { $in: storeIds } } : {};
  const rows = await orders.aggregate<GroupRow<{ storeId: string }>>([{ $match: { $and: [salesMatch(), match] } }, salesGroup({ storeId: "$storeId" })]).toArray();
  const result = new Map<string, { sales: CurrencySales[]; orders: number }>();
  for (const row of rows) {
    const entry = result.get(row._id.storeId) ?? { sales: [], orders: 0 };
    const sales = toSales(row);
    entry.sales.push(sales);
    entry.orders += sales.orders;
    result.set(row._id.storeId, entry);
  }
  return result;
}

/** Completed orders of each of these products: sales (refunded included) and free signups. */
export async function soldByProduct(productIds: string[]): Promise<Map<string, number>> {
  if (productIds.length === 0) return new Map();
  const { orders } = await collections();
  const rows = await orders.aggregate<{ _id: string; count: number }>([{ $match: { $and: [adminCountedOrders(), { status: { $in: ["paid", "refunded"] }, productId: { $in: productIds } }] } }, { $group: { _id: "$productId", count: { $sum: 1 } } }]).toArray();
  return new Map(rows.map((row) => [row._id, row.count]));
}
