import "server-only";

import { countedOrders, isCountedOrder, isTestOrder } from "@/lib/payments/mode";
import type { Document, Filter } from "mongodb";

import { collections, type OrderAnswerDoc, type OrderDoc } from "@/lib/db/collections";
import { orderEmailStatus, type OrderEmailStatus } from "@/lib/orders/email-status";
import { escapeRegex } from "@/lib/orders/csv";
import type { CustomerCursor, OrderStatusFilter } from "@/lib/orders/params";
import { buildSeries, customersPerRange, type DayRow, type Series } from "@/lib/orders/series";
import { totalsByCurrency, type Money } from "@/lib/products/money";

// Orders, customers and income for the signed-in creator. MongoDB has no row-level security, so
// every query here starts from `storeId`: callers pass the store id of `requireCreator()`, never an
// id from the request. Customers are derived from paid orders, so they can never drift from them.

/**
 * Leaves out the $0 orders made for order bump products (D-089): their money is in the parent order,
 * which lists the bump, so lists, customers and income count each sale once.
 */
const NOT_BUMP = { bumpOf: null };

export const PAGE_SIZE = 20;
export const CUSTOMER_PAGE_SIZE = 25;
const EXPORT_MAX_ROWS = 5000;

export type OrderRow = {
  id: string;
  productId: string;
  title: string;
  buyerName: string;
  buyerEmail: string;
  totalCents: number;
  currency: string;
  status: OrderDoc["status"];
  provider: OrderDoc["provider"];
  /** Paid with test keys (D-141). */
  test: boolean;
  /** Counts in totals now (a test order does not once payments are live). */
  counted: boolean;
  answers: OrderAnswerDoc[];
  createdAt: Date;
};

function toRow(doc: OrderDoc): OrderRow {
  return {
    id: doc._id,
    productId: doc.productId,
    title: doc.item.title,
    buyerName: doc.buyerName,
    buyerEmail: doc.buyerEmail,
    totalCents: doc.totalCents,
    currency: doc.currency,
    status: doc.status,
    provider: doc.provider,
    test: isTestOrder(doc),
    counted: isCountedOrder(doc),
    answers: doc.answers,
    createdAt: doc.createdAt,
  };
}

/** A prefix-or-substring text search over name and email, with the user's text escaped. */
function searchFilter(q: string | undefined): Filter<OrderDoc> {
  const text = q?.trim().slice(0, 80);
  if (!text) return {};
  const pattern = new RegExp(escapeRegex(text), "i");
  return { $or: [{ buyerEmail: pattern }, { buyerName: pattern }] };
}

export type OrderFilters = { status?: OrderStatusFilter; q?: string; product?: string };

function orderFilter(storeId: string, filters: OrderFilters): Filter<OrderDoc> {
  return {
    storeId,
    ...NOT_BUMP,
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.product ? { productId: filters.product } : {}),
    ...searchFilter(filters.q),
  };
}

export type OrderPage = { orders: OrderRow[]; nextBefore: string | null };

/** One page of this store's orders, newest first. `before` is the createdAt of the last row seen. */
export async function listOrders(storeId: string, options: OrderFilters & { before?: Date; limit?: number } = {}): Promise<OrderPage> {
  const { orders } = await collections();
  const limit = options.limit ?? PAGE_SIZE;
  const filter: Filter<OrderDoc> = { ...orderFilter(storeId, options), ...(options.before ? { createdAt: { $lt: options.before } } : {}) };
  const docs = await orders.find(filter).sort({ createdAt: -1 }).limit(limit + 1).toArray();
  const page = docs.slice(0, limit);
  return { orders: page.map(toRow), nextBefore: docs.length > limit ? (page.at(-1)?.createdAt.toISOString() ?? null) : null };
}

/** The store's orders matching the Orders page filters, newest first, for the orders CSV. */
export async function listOrdersForExport(storeId: string, filters: OrderFilters = {}): Promise<OrderRow[]> {
  const { orders } = await collections();
  const docs = await orders.find(orderFilter(storeId, filters)).sort({ createdAt: -1 }).limit(EXPORT_MAX_ROWS).toArray();
  return docs.map(toRow);
}

export type OrderDetail = OrderRow & {
  buyerPhone: string | null;
  subtotalCents: number;
  discountCents: number;
  paidAt: Date | null;
  accessCount: number;
  /** The product's current download limit, or null for unlimited or a deleted product. */
  downloadLimit: number | null;
  /** Refunds (D-053): a refund can be asked for a paid order taken by a provider (not a free one). */
  refundable: boolean;
  refundRequestedAt: Date | null;
  refundedAt: Date | null;
  amountRefundedCents: number;
  /** Delivery of the buyer's access email (null when none was tried yet). */
  accessEmail: OrderEmailStatus;
  /** The coupon used (D-088), or null. */
  coupon: { code: string; discountCents: number } | null;
  /** The order bump the buyer added (D-089), or null. */
  bump: { title: string; priceCents: number } | null;
};

/** One order of this store for the details drawer, or null when it is not this store's. */
export async function findOrderDetail(storeId: string, orderId: string): Promise<OrderDetail | null> {
  const { orders, products } = await collections();
  const doc = await orders.findOne({ _id: orderId, storeId });
  if (!doc) return null;
  const product = await products.findOne({ _id: doc.productId, storeId }, { projection: { downloadLimit: 1 } });
  return {
    ...toRow(doc),
    buyerPhone: doc.buyerPhone,
    subtotalCents: doc.subtotalCents,
    discountCents: doc.discountCents,
    paidAt: doc.paidAt,
    accessCount: doc.accessCount ?? 0,
    downloadLimit: product?.downloadLimit ?? null,
    refundable: doc.status === "paid" && doc.provider !== "free" && Boolean(doc.providerPaymentId),
    refundRequestedAt: doc.refundRequestedAt ?? null,
    refundedAt: doc.refundedAt ?? null,
    amountRefundedCents: doc.amountRefundedCents ?? 0,
    // Read only after the order was found with this store's id, so it is never another store's.
    accessEmail: await orderEmailStatus(doc._id),
    coupon: doc.coupon ? { code: doc.coupon.code, discountCents: doc.coupon.discountCents } : null,
    bump: doc.bump ? { title: doc.bump.title, priceCents: doc.bump.priceCents } : null,
  };
}

/** A paid order of THIS store that a provider took, for the refund action. Null when it is not refundable. */
export async function findRefundableOrder(
  storeId: string,
  orderId: string,
): Promise<{ id: string; provider: "paypal" | "stripe" | "mock"; providerPaymentId: string; totalCents: number } | null> {
  const { orders } = await collections();
  const doc = await orders.findOne(
    { _id: orderId, storeId, status: "paid", provider: { $in: ["paypal", "stripe", "mock"] }, providerPaymentId: { $type: "string" } },
    { projection: { provider: 1, providerPaymentId: 1, totalCents: 1 } },
  );
  if (!doc || doc.provider === "free" || !doc.providerPaymentId) return null;
  return { id: doc._id, provider: doc.provider, providerPaymentId: doc.providerPaymentId, totalCents: doc.totalCents };
}

/** Notes that the creator asked for a refund. The order stays paid until the provider's refund event arrives. */
export async function markRefundRequested(storeId: string, orderId: string): Promise<void> {
  const { orders } = await collections();
  await orders.updateOne({ _id: orderId, storeId }, { $set: { refundRequestedAt: new Date() } });
}

/** True when the store has at least one paid or refunded order (D-079: such a store is never locked). */
export async function storeHasOrders(storeId: string): Promise<boolean> {
  const { orders } = await collections();
  const order = await orders.findOne({ storeId, status: { $in: ["paid", "refunded"] } }, { projection: { _id: 1 } });
  return order !== null;
}

/** How many of the store's orders have each status, among those matching the search and product filter. */
export async function countOrdersByStatus(storeId: string, filters: Omit<OrderFilters, "status"> = {}): Promise<Record<OrderStatusFilter, number>> {
  const { orders } = await collections();
  const rows = await orders.aggregate<{ _id: OrderStatusFilter; count: number }>([{ $match: orderFilter(storeId, { q: filters.q, product: filters.product }) }, { $group: { _id: "$status", count: { $sum: 1 } } }]).toArray();
  const counts: Record<OrderStatusFilter, number> = { paid: 0, pending: 0, refunded: 0, failed: 0 };
  for (const row of rows) counts[row._id] = row.count;
  return counts;
}

export type CustomerRow = {
  /** The id of their latest paid order: opens the drawer and pages the list, so no email goes into a URL. */
  key: string;
  email: string;
  name: string;
  phone: string | null;
  orderCount: number;
  /** What they paid, per currency (D-146). */
  totals: Money[];
  lastOrderAt: Date;
  /** Distinct products bought, newest first. */
  products: string[];
  answersCount: number;
};

type CustomerAgg = {
  _id: string;
  name: string;
  phone: string | null;
  orderCount: number;
  amounts: Money[];
  lastOrderAt: Date;
  lastOrderId: string;
  products: string[];
  productIds: string[];
  answersCount: number;
};

export type CustomerPage = { customers: CustomerRow[]; next: CustomerCursor | null };

/** The customer list's search: the email, or any name they ordered under. */
function customerSearch(q: string | undefined): Document[] {
  const text = q?.trim().slice(0, 80);
  if (!text) return [];
  const pattern = new RegExp(escapeRegex(text), "i");
  return [{ $match: { $or: [{ _id: pattern }, { names: pattern }] } }];
}

/**
 * The store's customers (people with at least one paid order) with their totals, newest buyer
 * first. `product` keeps only people who bought that product (their totals stay complete);
 * `after` continues from the last row of the previous page.
 */
export async function listCustomers(storeId: string, options: { q?: string; product?: string; after?: CustomerCursor; limit?: number } = {}): Promise<CustomerPage> {
  const { orders } = await collections();
  const limit = options.limit ?? CUSTOMER_PAGE_SIZE;
  const after = options.after;
  const groups = await orders
    .aggregate<CustomerAgg>([
      { $match: { storeId, status: "paid", ...NOT_BUMP, ...countedOrders() } },
      { $sort: { paidAt: -1, _id: -1 } },
      {
        $group: {
          _id: "$buyerEmail",
          // The name on their first order: a later order under another name must not rename them (QA #70).
          name: { $last: "$buyerName" },
          names: { $addToSet: "$buyerName" },
          phone: { $first: "$buyerPhone" },
          orderCount: { $sum: 1 },
          // Added up per currency below: an old order can be in another currency than the store.
          amounts: { $push: { currency: "$currency", cents: "$totalCents" } },
          lastOrderAt: { $first: "$paidAt" },
          lastOrderId: { $first: "$_id" },
          products: { $addToSet: "$item.title" },
          productIds: { $addToSet: "$productId" },
          answersCount: { $sum: { $size: { $ifNull: ["$answers", []] } } },
        },
      },
      // Searched after grouping, so a search by any of their names finds the whole customer.
      ...customerSearch(options.q),
      ...(options.product ? [{ $match: { productIds: options.product } }] : []),
      ...(after ? [{ $match: { $or: [{ lastOrderAt: { $lt: after.at } }, { lastOrderAt: after.at, lastOrderId: { $lt: after.id } }] } }] : []),
      { $sort: { lastOrderAt: -1, lastOrderId: -1 } },
      { $limit: limit + 1 },
    ])
    .toArray();

  const page = groups.slice(0, limit);
  const last = page.at(-1);
  return {
    customers: page.map((group) => ({
      key: group.lastOrderId,
      email: group._id,
      name: group.name,
      phone: group.phone,
      orderCount: group.orderCount,
      totals: totalsByCurrency(group.amounts),
      lastOrderAt: group.lastOrderAt,
      products: group.products,
      answersCount: group.answersCount,
    })),
    next: groups.length > limit && last ? { at: last.lastOrderAt, id: last.lastOrderId } : null,
  };
}

export type CustomerDetail = {
  key: string;
  email: string;
  name: string;
  /** Other names used on their later orders, newest first. */
  otherNames: string[];
  phone: string | null;
  orderCount: number;
  /** What they paid, per currency (D-146). */
  totals: Money[];
  firstOrderAt: Date | null;
  lastOrderAt: Date | null;
  orders: { id: string; title: string; totalCents: number; currency: string; paidAt: Date | null; provider: OrderDoc["provider"]; test: boolean; answers: OrderAnswerDoc[] }[];
};

/**
 * A customer of this store for the details drawer, found through one of their orders (`orderId`).
 * Only this store's orders are read, and only paid ones count; null when there are none.
 */
export async function findCustomerDetail(storeId: string, orderId: string): Promise<CustomerDetail | null> {
  const { orders } = await collections();
  const order = await orders.findOne({ _id: orderId, storeId }, { projection: { buyerEmail: 1 } });
  if (!order) return null;
  const docs = await orders.find({ storeId, buyerEmail: order.buyerEmail, status: "paid", ...NOT_BUMP, ...countedOrders() }).sort({ paidAt: -1 }).limit(100).toArray();
  const latest = docs[0];
  if (!latest) return null;
  // Asked for on its own: the list above stops at 100 orders.
  const [first] = await orders
    .find({ storeId, buyerEmail: order.buyerEmail, status: "paid", ...NOT_BUMP, ...countedOrders() }, { projection: { buyerName: 1 } })
    .sort({ paidAt: 1, _id: 1 })
    .limit(1)
    .toArray();
  const name = first?.buyerName ?? latest.buyerName;
  return {
    key: latest._id,
    email: latest.buyerEmail,
    name,
    otherNames: [...new Set(docs.map((doc) => doc.buyerName))].filter((other) => other !== name),
    phone: docs.find((doc) => doc.buyerPhone)?.buyerPhone ?? null,
    orderCount: docs.length,
    totals: totalsByCurrency(docs.map((doc) => ({ currency: doc.currency, cents: doc.totalCents }))),
    firstOrderAt: docs.at(-1)?.paidAt ?? null,
    lastOrderAt: latest.paidAt,
    orders: docs.map((doc) => ({ id: doc._id, title: doc.item.title, totalCents: doc.totalCents, currency: doc.currency, paidAt: doc.paidAt, provider: doc.provider, test: isTestOrder(doc), answers: doc.answers })),
  };
}

/** Every paid order of the store with buyer details and answers, for the customers CSV. */
export async function listPaidOrdersForExport(storeId: string, limit = EXPORT_MAX_ROWS): Promise<OrderRow[]> {
  const { orders } = await collections();
  const docs = await orders.find({ storeId, status: "paid", ...NOT_BUMP }).sort({ paidAt: -1 }).limit(limit).toArray();
  return docs.map((doc) => ({ ...toRow(doc), createdAt: doc.paidAt ?? doc.createdAt }));
}

export type IncomeStats = {
  series: Series;
  customersInRange: number;
  /**
   * Different buyers (by email) in the last 7, 30 and 90 days (up to `days`). Adding up the daily
   * numbers would count one buyer once per day they bought, so the cards use these instead.
   */
  customersByRange: Record<number, number>;
  topProducts: { productId: string; title: string; orders: number; revenueCents: number }[];
  refundedCents: number;
  totalPaidOrders: number;
};

/** Paid sales of the last `days` UTC days in the store's currency, per day, plus top products. */
export async function incomeStats(storeId: string, currency: string, days: number, now = new Date()): Promise<IncomeStats> {
  const { orders } = await collections();
  const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (days - 1)));
  const paidInRange = { storeId, status: "paid" as const, currency, paidAt: { $gte: since }, ...NOT_BUMP, ...countedOrders() };

  const [dayRows, customers, top, refunded, totalPaidOrders] = await Promise.all([
    orders
      .aggregate<{ _id: string; revenueCents: number; orders: number; buyers: string[] }>([
        { $match: paidInRange },
        { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$paidAt", timezone: "UTC" } }, revenueCents: { $sum: "$totalCents" }, orders: { $sum: 1 }, buyers: { $addToSet: "$buyerEmail" } } },
      ])
      .toArray(),
    orders.distinct("buyerEmail", paidInRange),
    // An order bump's price is moved from the main product to the bump product (D-089).
    orders
      .aggregate<{ _id: string; title: string; orders: number; revenueCents: number }>([
        { $match: paidInRange },
        { $sort: { paidAt: -1 } },
        {
          $facet: {
            main: [{ $group: { _id: "$productId", title: { $first: "$item.title" }, orders: { $sum: 1 }, revenueCents: { $sum: { $subtract: ["$totalCents", { $ifNull: ["$bump.priceCents", 0] }] } } } }],
            bumps: [{ $match: { "bump.productId": { $type: "string" } } }, { $group: { _id: "$bump.productId", title: { $first: "$bump.title" }, orders: { $sum: 1 }, revenueCents: { $sum: "$bump.priceCents" } } }],
          },
        },
        { $project: { rows: { $concatArrays: ["$main", "$bumps"] } } },
        { $unwind: "$rows" },
        { $group: { _id: "$rows._id", title: { $first: "$rows.title" }, orders: { $sum: "$rows.orders" }, revenueCents: { $sum: "$rows.revenueCents" } } },
        { $sort: { revenueCents: -1 } },
        { $limit: 5 },
      ])
      .toArray(),
    orders.aggregate<{ total: number }>([{ $match: { storeId, status: "refunded", currency, createdAt: { $gte: since }, ...NOT_BUMP, ...countedOrders() } }, { $group: { _id: null, total: { $sum: "$totalCents" } } }]).toArray(),
    orders.countDocuments({ storeId, status: "paid", ...NOT_BUMP, ...countedOrders() }),
  ]);

  const rows: DayRow[] = dayRows.map((row) => ({ day: row._id, revenueCents: row.revenueCents, orders: row.orders, customers: row.buyers.length }));
  return {
    series: buildSeries(rows, days, now),
    customersInRange: customers.length,
    customersByRange: customersPerRange(dayRows, days, now),
    topProducts: top.map((row) => ({ productId: row._id, title: row.title, orders: row.orders, revenueCents: row.revenueCents })),
    refundedCents: refunded[0]?.total ?? 0,
    totalPaidOrders,
  };
}

export type SourceRow = { source: string; orders: number; revenueCents: number; topCampaign: string | null };

/**
 * Paid sales by where the buyer came from (D-112), for this store and currency over the last `days`
 * days, best first. Revenue leaves out partial refunds; fully refunded orders are not "paid". Free
 * orders (lead magnets, free products) and bump orders are not sales here. No source: "direct".
 */
export async function salesBySource(storeId: string, currency: string, days: number, now = new Date()): Promise<SourceRow[]> {
  const { orders } = await collections();
  const since = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  const rows = await orders
    .aggregate<{ _id: { source: string; campaign: string | null }; orders: number; revenueCents: number }>([
      { $match: { storeId, status: "paid", currency, totalCents: { $gt: 0 }, paidAt: { $gte: since }, ...NOT_BUMP, ...countedOrders() } },
      {
        $group: {
          _id: { source: { $ifNull: ["$attribution.source", "direct"] }, campaign: { $ifNull: ["$attribution.campaign", null] } },
          orders: { $sum: 1 },
          revenueCents: { $sum: { $subtract: ["$totalCents", { $ifNull: ["$amountRefundedCents", 0] }] } },
        },
      },
    ])
    .toArray();

  const bySource = new Map<string, SourceRow & { campaignOrders: number }>();
  for (const row of rows) {
    const current = bySource.get(row._id.source) ?? { source: row._id.source, orders: 0, revenueCents: 0, topCampaign: null, campaignOrders: 0 };
    current.orders += row.orders;
    current.revenueCents += row.revenueCents;
    if (row._id.campaign && row.orders > current.campaignOrders) {
      current.topCampaign = row._id.campaign;
      current.campaignOrders = row.orders;
    }
    bySource.set(row._id.source, current);
  }
  return [...bySource.values()]
    .map((row): SourceRow => ({ source: row.source, orders: row.orders, revenueCents: row.revenueCents, topCampaign: row.topCampaign }))
    .sort((a, b) => b.revenueCents - a.revenueCents || b.orders - a.orders || a.source.localeCompare(b.source))
    .slice(0, 20);
}
