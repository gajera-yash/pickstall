import "server-only";

import { ObjectId, type Filter } from "mongodb";

import { PLANNED_PRICE_CENTS, type PaidPlan } from "@/lib/config";
import { accessMatches, dayRange, effectivePriceCents, moneyOf, type CreatorFilters, type CurrencySales, type OrderFilters, type ProductFilters } from "@/lib/admin/sales-rules";
import { freeOrdersMatch, salesByCurrency, salesByStore, salesMatch, soldByProduct, usdConverter } from "@/lib/admin/sales";
import { collections, type AuditLogDoc, type OrderDoc, type ProductDoc, type StoreDoc } from "@/lib/db/collections";
import { getDb } from "@/lib/db/mongo";
import { laterOf, lastSignIns, storeProgress } from "@/lib/admin/setup-funnel";
import { storeStage, type StoreProgress, type StoreStage } from "@/lib/admin/setup-funnel-rules";
import { escapeRegex } from "@/lib/orders/csv";
import { isTestOrder } from "@/lib/payments/mode";
import { storeAccess, type StoreAccess } from "@/lib/plans/access";

// Platform admin data (D-104), read-only. Only called from /admin pages after requireAdmin(); these
// functions read across all stores on purpose. Better Auth's `user` collection is only read.

const DAY_MS = 24 * 60 * 60 * 1000;
const NOT_BUMP = { bumpOf: { $in: [null] } };
const PAGE = 50;

/** Better Auth ids may be ObjectIds in MongoDB; stores keep them as strings. */
function userIdFilter(id: string) {
  return ObjectId.isValid(id) && id.length === 24 ? { _id: new ObjectId(id) } : { _id: id as unknown as ObjectId };
}

export async function ownerEmails(ownerIds: string[]): Promise<Map<string, string>> {
  if (ownerIds.length === 0) return new Map();
  const db = await getDb();
  const ids = ownerIds.map((id) => userIdFilter(id)._id);
  const users = await db.collection("user").find({ _id: { $in: ids } }, { projection: { email: 1 } }).toArray();
  return new Map(users.map((user) => [String(user._id), typeof user.email === "string" ? user.email : ""]));
}

export type MoneyByCurrency = { currency: string; cents: number }[];

export type AdminOverview = {
  creators: number;
  signups7: number;
  signups30: number;
  liveStores: number;
  paid: Record<PaidPlan, number>;
  founding: number;
  trials: number;
  paused: number;
  /** Paid plans on stores whose free trial has already ended (for the trial conversion). */
  paidAfterTrial: number;
  trialsEndingSoon: number;
  mrrCents: number;
  /** Sales (paid orders with money in them) in the last 30 days. */
  orders30: number;
  /** Free orders (lead magnets, 100% coupons) in the last 30 days. */
  freeOrders30: number;
  /** Net sales: what buyers paid minus refunds, per currency. */
  sales30: MoneyByCurrency;
  salesAll: MoneyByCurrency;
  refundsAll: MoneyByCurrency;
  subscribers: number;
  broadcasts30: number;
};

function accessOf(store: Pick<StoreDoc, "planTier" | "trialEndsAt" | "foundingEndsAt" | "billing">, now: Date): StoreAccess {
  return storeAccess(store, now);
}

/** The platform's headline numbers. Sales are creators' sales (their money), by currency. */
export async function adminOverview(now: Date = new Date()): Promise<AdminOverview> {
  const { stores, orders, subscribers, broadcasts } = await collections();
  const since7 = new Date(now.getTime() - 7 * DAY_MS);
  const since30 = new Date(now.getTime() - 30 * DAY_MS);
  const all = await stores.find({ deletedAt: { $exists: false } }, { projection: { planTier: 1, suspendedAt: 1, trialEndsAt: 1, foundingEndsAt: 1, billing: 1, isPublished: 1, createdAt: 1 } }).toArray();

  const overview: AdminOverview = { creators: all.length, signups7: 0, signups30: 0, liveStores: 0, paid: { starter: 0, pro: 0 }, founding: 0, trials: 0, paused: 0, paidAfterTrial: 0, trialsEndingSoon: 0, mrrCents: 0, orders30: 0, freeOrders30: 0, sales30: [], salesAll: [], refundsAll: [], subscribers: 0, broadcasts30: 0 };
  for (const store of all) {
    if (store.createdAt >= since7) overview.signups7 += 1;
    if (store.createdAt >= since30) overview.signups30 += 1;
    if (store.isPublished) overview.liveStores += 1;
    const access = accessOf(store, now);
    if (access.plan && (access.state === "active" || access.state === "past_due")) {
      overview.paid[access.plan] += 1;
      if (store.trialEndsAt && store.trialEndsAt <= now) overview.paidAfterTrial += 1;
      overview.mrrCents += PLANNED_PRICE_CENTS[access.plan];
    } else if (access.state === "founding") overview.founding += 1;
    else if (access.state === "trial") {
      overview.trials += 1;
      if (access.daysLeft !== null && access.daysLeft <= 7) overview.trialsEndingSoon += 1;
    } else if (access.state === "paused") overview.paused += 1;
  }

  const [sales30, salesAll, free30, subscriberCount, broadcastCount] = await Promise.all([
    salesByCurrency({ paidAt: { $gte: since30 } }),
    salesByCurrency(),
    orders.countDocuments({ ...freeOrdersMatch(), paidAt: { $gte: since30 } }),
    subscribers.countDocuments({ status: "subscribed" }),
    broadcasts.countDocuments({ createdAt: { $gte: since30 } }),
  ]);
  overview.sales30 = moneyOf(sales30, "netCents");
  overview.salesAll = moneyOf(salesAll, "netCents");
  overview.refundsAll = moneyOf(salesAll, "refundedCents");
  overview.orders30 = sales30.reduce((sum, row) => sum + row.orders, 0);
  overview.freeOrders30 = free30;
  overview.subscribers = subscriberCount;
  overview.broadcasts30 = broadcastCount;
  return overview;
}

export type AdminStoreRow = {
  id: string;
  name: string;
  slug: string;
  ownerEmail: string;
  isPublished: boolean;
  access: StoreAccess;
  stripeConnected: boolean;
  createdAt: Date;
};

export type AdminStoreListRow = AdminStoreRow & { sales: MoneyByCurrency; refunds: MoneyByCurrency; orders: number; products: number; stage: StoreStage; lastActive: Date | null };

const STORE_LIST_PROJECTION = { name: 1, slug: 1, ownerId: 1, isPublished: 1, planTier: 1, suspendedAt: 1, trialEndsAt: 1, foundingEndsAt: 1, billing: 1, stripeChargesEnabled: 1, "paypal.mode": 1, "paypal.connectedAt": 1, createdAt: 1, profileSavedAt: 1, publishedAt: 1, lastActiveAt: 1 } as const;
/** Most stores the creators list filters and sorts in memory (plan state is computed, not stored). */
const STORE_LIST_MAX = 5000;

/** The stores matching a name, username or exact owner email search. */
async function storeSearchFilter(text: string | undefined): Promise<Filter<StoreDoc>> {
  const q = text?.trim().slice(0, 100);
  if (!q) return {};
  if (q.includes("@")) {
    const db = await getDb();
    const users = await db.collection("user").find({ email: q.toLowerCase() }, { projection: { _id: 1 } }).limit(5).toArray();
    return { ownerId: { $in: users.map((user) => String(user._id)) } };
  }
  return { $or: [{ name: { $regex: escapeRegex(q), $options: "i" } }, { slug: { $regex: escapeRegex(q.toLowerCase()) } }] };
}

/**
 * Creators' stores for the admin list (D-153): search, plan state, live or draft, newest first or by
 * net sales (approximate USD across currencies), 50 a page, with each store's sales, orders and products.
 */
export async function adminCreatorList(filters: CreatorFilters, now: Date = new Date()): Promise<{ rows: AdminStoreListRow[]; total: number; hasMore: boolean }> {
  const { stores, products } = await collections();
  const filter: Filter<StoreDoc> = {
    deletedAt: { $exists: false },
    ...(filters.live ? { isPublished: filters.live === "live" } : {}),
    ...(await storeSearchFilter(filters.q)),
  };
  const docs = await stores.find(filter, { projection: STORE_LIST_PROJECTION }).sort({ createdAt: -1 }).limit(STORE_LIST_MAX).toArray();
  let matching = docs.map((doc) => ({ doc, access: accessOf(doc, now) })).filter((row) => !filters.state || accessMatches(row.access, filters.state));
  // The setup step filter (D-162) needs every matching store's progress; otherwise only the page's.
  let progress = new Map<string, StoreProgress>();
  if (filters.step) {
    progress = await storeProgress(matching.map((row) => row.doc));
    matching = matching.filter((row) => {
      const stuckAt = storeStage(progress.get(row.doc._id) as StoreProgress, now).stuckAt;
      return filters.step === "complete" ? stuckAt === null : stuckAt === filters.step;
    });
  }

  // Sorting by sales needs every matching store's sales; newest first needs only the page's.
  const byStore = await salesByStore(filters.sort === "sales" ? null : matching.slice((filters.page - 1) * PAGE, filters.page * PAGE).map((row) => row.doc._id));
  let ordered = matching;
  if (filters.sort === "sales") {
    const convert = await usdConverter([...byStore.values()].flatMap((entry) => entry.sales.map((row) => row.currency)));
    const usd = (id: string) => (byStore.get(id)?.sales ?? []).reduce((sum, row) => sum + (convert(row.netCents, row.currency) ?? 0), 0);
    const totals = new Map(matching.map((row) => [row.doc._id, usd(row.doc._id)]));
    ordered = [...matching].sort((a, b) => (totals.get(b.doc._id) ?? 0) - (totals.get(a.doc._id) ?? 0) || b.doc.createdAt.getTime() - a.doc.createdAt.getTime());
  }
  const page = ordered.slice((filters.page - 1) * PAGE, filters.page * PAGE);
  const ids = page.map((row) => row.doc._id);
  const pageProgress = filters.step ? progress : await storeProgress(page.map((row) => row.doc));
  const [emails, productCounts, signIns] = await Promise.all([
    ownerEmails(page.map((row) => row.doc.ownerId)),
    products.aggregate<{ _id: string; count: number }>([{ $match: { storeId: { $in: ids }, deletedAt: { $in: [null] } } }, { $group: { _id: "$storeId", count: { $sum: 1 } } }]).toArray(),
    lastSignIns(page.map((row) => row.doc.ownerId)),
  ]);
  const productMap = new Map(productCounts.map((row) => [row._id, row.count]));
  return {
    rows: page.map(({ doc, access }) => {
      const sales: CurrencySales[] = byStore.get(doc._id)?.sales ?? [];
      return {
        id: doc._id,
        name: doc.name,
        slug: doc.slug,
        ownerEmail: emails.get(doc.ownerId) ?? "",
        isPublished: doc.isPublished,
        access,
        stripeConnected: doc.stripeChargesEnabled || Boolean(doc.paypal),
        createdAt: doc.createdAt,
        sales: moneyOf(sales, "netCents"),
        refunds: moneyOf(sales, "refundedCents"),
        orders: byStore.get(doc._id)?.orders ?? 0,
        products: productMap.get(doc._id) ?? 0,
        stage: storeStage(pageProgress.get(doc._id) as StoreProgress, now),
        lastActive: laterOf(doc.lastActiveAt, signIns.get(doc.ownerId)),
      };
    }),
    total: matching.length,
    hasMore: ordered.length > filters.page * PAGE,
  };
}

/** Creators' stores, newest first, searchable by store name, username or owner email. */
export async function adminListStores(options: { q?: string; before?: Date } = {}, now: Date = new Date()): Promise<{ rows: AdminStoreRow[]; nextBefore: string | null }> {
  const { stores } = await collections();
  const q = options.q?.trim().slice(0, 100);
  let ownerFilter: string[] | null = null;
  if (q && q.includes("@")) {
    const db = await getDb();
    const users = await db.collection("user").find({ email: q.toLowerCase() }, { projection: { _id: 1 } }).limit(5).toArray();
    ownerFilter = users.map((user) => String(user._id));
  }
  const filter = {
    deletedAt: { $exists: false },
    ...(options.before ? { createdAt: { $lt: options.before } } : {}),
    ...(ownerFilter ? { ownerId: { $in: ownerFilter } } : q ? { $or: [{ name: { $regex: escapeRegex(q), $options: "i" } }, { slug: { $regex: escapeRegex(q.toLowerCase()) } }] } : {}),
  };
  const docs = await stores.find(filter, { projection: { name: 1, slug: 1, ownerId: 1, isPublished: 1, planTier: 1, suspendedAt: 1, trialEndsAt: 1, foundingEndsAt: 1, billing: 1, stripeChargesEnabled: 1, "paypal.mode": 1, createdAt: 1 } }).sort({ createdAt: -1 }).limit(PAGE + 1).toArray();
  const page = docs.slice(0, PAGE);
  const emails = await ownerEmails(page.map((doc) => doc.ownerId));
  return {
    rows: page.map((doc) => ({ id: doc._id, name: doc.name, slug: doc.slug, ownerEmail: emails.get(doc.ownerId) ?? "", isPublished: doc.isPublished, access: accessOf(doc, now), stripeConnected: doc.stripeChargesEnabled || Boolean(doc.paypal), createdAt: doc.createdAt })),
    nextBefore: docs.length > PAGE ? (page.at(-1)?.createdAt.toISOString() ?? null) : null,
  };
}

export type AdminStoreDetail = AdminStoreRow & {
  currency: string;
  suspendedAt: Date | null;
  suspendReason: string | null;
  broadcastsBlocked: boolean;
  trialEndsAt: Date | null;
  products: { id: string; title: string; type: string; status: string; priceCents: number; salePriceCents: number | null; effectiveCents: number }[];
  orders: { paid: number; free: number; sales: MoneyByCurrency; refunds: MoneyByCurrency; recent: { id: string; title: string; buyerEmail: string; totalCents: number; currency: string; status: string; createdAt: Date }[] };
  subscribers: { subscribed: number; unsubscribed: number; bounced: number; complained: number };
  broadcasts: number;
};

/** One store with its products, orders, list and broadcasts. */
export async function adminStoreDetail(storeId: string, now: Date = new Date()): Promise<AdminStoreDetail | null> {
  const { stores, products, orders, subscribers, broadcasts } = await collections();
  const doc = await stores.findOne({ _id: storeId });
  if (!doc) return null;
  const [emails, productDocs, salesRows, free, recent, subRows, broadcastCount] = await Promise.all([
    ownerEmails([doc.ownerId]),
    products.find({ storeId, deletedAt: { $in: [null] } }, { projection: { title: 1, type: 1, status: 1, priceCents: 1, salePriceCents: 1 } }).sort({ createdAt: -1 }).limit(100).toArray(),
    salesByCurrency({ storeId }),
    orders.countDocuments({ ...freeOrdersMatch(), storeId }),
    orders.find({ storeId, ...NOT_BUMP }, { projection: { item: 1, buyerEmail: 1, totalCents: 1, currency: 1, status: 1, createdAt: 1 } }).sort({ createdAt: -1 }).limit(10).toArray(),
    subscribers.aggregate<{ _id: { status: string; reason: string | null }; count: number }>([{ $match: { storeId } }, { $group: { _id: { status: "$status", reason: { $ifNull: ["$unsubscribeReason", null] } }, count: { $sum: 1 } } }]).toArray(),
    broadcasts.countDocuments({ storeId }),
  ]);
  const subs = { subscribed: 0, unsubscribed: 0, bounced: 0, complained: 0 };
  for (const row of subRows) {
    if (row._id.status === "subscribed") subs.subscribed += row.count;
    else {
      subs.unsubscribed += row.count;
      if (row._id.reason === "bounced") subs.bounced += row.count;
      if (row._id.reason === "complained") subs.complained += row.count;
    }
  }
  return {
    id: doc._id,
    name: doc.name,
    slug: doc.slug,
    ownerEmail: emails.get(doc.ownerId) ?? "",
    isPublished: doc.isPublished,
    access: accessOf(doc, now),
    stripeConnected: doc.stripeChargesEnabled || Boolean(doc.paypal),
    createdAt: doc.createdAt,
    currency: doc.currency,
    suspendedAt: doc.suspendedAt ?? null,
    suspendReason: doc.suspendReason ?? null,
    broadcastsBlocked: doc.broadcastsBlocked === true,
    trialEndsAt: doc.trialEndsAt ?? null,
    products: productDocs.map((product) => ({ id: product._id, title: product.title, type: product.type, status: product.status, priceCents: product.priceCents, salePriceCents: product.salePriceCents ?? null, effectiveCents: effectivePriceCents(product) })),
    orders: {
      paid: salesRows.reduce((sum, row) => sum + row.orders, 0),
      free,
      sales: moneyOf(salesRows, "netCents"),
      refunds: moneyOf(salesRows, "refundedCents"),
      recent: recent.map((order) => ({ id: order._id, title: order.item.title, buyerEmail: order.buyerEmail, totalCents: order.totalCents, currency: order.currency, status: order.status, createdAt: order.createdAt })),
    },
    subscribers: subs,
    broadcasts: broadcastCount,
  };
}

export type AdminOrderRow = { id: string; storeId: string; storeSlug: string; title: string; buyerEmail: string; totalCents: number; refundedCents: number; currency: string; status: string; provider: string; test: boolean; createdAt: Date };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The Mongo filter for the admin order filters (D-153). Bump orders are part of their main order. */
export function adminOrderFilter(filters: Omit<OrderFilters, "before">): Filter<OrderDoc> {
  const q = filters.q?.trim().slice(0, 200);
  const parts: Filter<OrderDoc>[] = [NOT_BUMP];
  if (q) parts.push(UUID.test(q) ? { _id: q.toLowerCase() } : q.includes("@") ? { buyerEmail: q.toLowerCase() } : { "item.title": { $regex: escapeRegex(q), $options: "i" } });
  if (filters.status) parts.push({ status: filters.status });
  if (filters.provider) parts.push({ provider: filters.provider });
  // Test: mock orders, and PayPal or Stripe orders paid with test keys (the D-141 rule).
  const test: Filter<OrderDoc> = { $or: [{ provider: "mock" }, { provider: { $in: ["paypal", "stripe"] }, testMode: true }, { provider: "paypal", testMode: { $exists: false } }, { provider: "stripe", testMode: { $exists: false }, providerSessionId: /^cs_test_/ }] };
  if (filters.mode === "test") parts.push(test);
  if (filters.mode === "live") parts.push({ $nor: [test] });
  const range = dayRange(filters);
  if (range) parts.push({ createdAt: range });
  return parts.length === 1 ? NOT_BUMP : { $and: parts };
}

const ORDER_PROJECTION = { storeId: 1, item: 1, buyerEmail: 1, totalCents: 1, amountRefundedCents: 1, currency: 1, status: 1, provider: 1, testMode: 1, providerSessionId: 1, createdAt: 1 } as const;

async function orderRows(docs: Pick<OrderDoc, keyof typeof ORDER_PROJECTION | "_id">[]): Promise<AdminOrderRow[]> {
  const { stores } = await collections();
  const slugs = new Map((await stores.find({ _id: { $in: [...new Set(docs.map((doc) => doc.storeId))] } }, { projection: { slug: 1 } }).toArray()).map((store) => [store._id, store.slug]));
  return docs.map((doc) => ({
    id: doc._id,
    storeId: doc.storeId,
    storeSlug: slugs.get(doc.storeId) ?? "",
    title: doc.item.title,
    buyerEmail: doc.buyerEmail,
    totalCents: doc.totalCents,
    refundedCents: Math.min(doc.totalCents, doc.amountRefundedCents ?? (doc.status === "refunded" ? doc.totalCents : 0)),
    currency: doc.currency,
    status: doc.status,
    provider: doc.provider,
    test: isTestOrder(doc),
    createdAt: doc.createdAt,
  }));
}

export type AdminOrderList = {
  rows: AdminOrderRow[];
  nextBefore: string | null;
  /** All orders matching the filters, and their sales (orders that count, net of refunds). */
  matched: number;
  sales: CurrencySales[];
};

/** All stores' orders with the admin filters, newest first, 50 a page, with the filtered totals. */
export async function adminOrderList(filters: OrderFilters): Promise<AdminOrderList> {
  const { orders } = await collections();
  const filter = adminOrderFilter(filters);
  const [docs, matched, sales] = await Promise.all([
    orders.find(filters.before ? { $and: [filter, { createdAt: { $lt: filters.before } }] } : filter, { projection: ORDER_PROJECTION }).sort({ createdAt: -1 }).limit(PAGE + 1).toArray(),
    orders.countDocuments(filter),
    salesByCurrency(filter),
  ]);
  const page = docs.slice(0, PAGE);
  return { rows: await orderRows(page), nextBefore: docs.length > PAGE ? (page.at(-1)?.createdAt.toISOString() ?? null) : null, matched, sales };
}

/** The filtered orders for the admin CSV, newest first, at most 5,000. */
export async function adminOrdersForExport(filters: OrderFilters): Promise<AdminOrderRow[]> {
  const { orders } = await collections();
  return orderRows(await orders.find(adminOrderFilter(filters), { projection: ORDER_PROJECTION }).sort({ createdAt: -1 }).limit(5000).toArray());
}

export type AdminProductRow = {
  id: string;
  storeId: string;
  storeSlug: string;
  title: string;
  type: string;
  status: string;
  priceCents: number;
  salePriceCents: number | null;
  /** What buyers pay now: the sale price, or the regular price. */
  effectiveCents: number;
  /** The store's currency; empty when the store is gone. */
  currency: string;
  slug: string;
  /** Completed orders (sales and free signups) that count. */
  sold: number;
  createdAt: Date;
};

/** Latest products of all stores (50), searchable by title, by status and type. */
export async function adminListProducts(options: ProductFilters = {}): Promise<AdminProductRow[]> {
  const { products, stores } = await collections();
  const q = options.q?.trim().slice(0, 100);
  const filter: Filter<ProductDoc> = {
    deletedAt: { $in: [null] },
    ...(q ? { title: { $regex: escapeRegex(q), $options: "i" } } : {}),
    ...(options.status ? { status: options.status } : {}),
    ...(options.type ? { type: options.type } : {}),
  };
  const docs = await products.find(filter, { projection: { storeId: 1, title: 1, type: 1, status: 1, priceCents: 1, salePriceCents: 1, slug: 1, createdAt: 1 } }).sort({ createdAt: -1 }).limit(PAGE).toArray();
  const [storeDocs, sold] = await Promise.all([
    stores.find({ _id: { $in: [...new Set(docs.map((doc) => doc.storeId))] } }, { projection: { slug: 1, currency: 1 } }).toArray(),
    soldByProduct(docs.map((doc) => doc._id)),
  ]);
  const byId = new Map(storeDocs.map((store) => [store._id, store]));
  return docs.map((doc) => ({
    id: doc._id,
    storeId: doc.storeId,
    storeSlug: byId.get(doc.storeId)?.slug ?? "",
    title: doc.title,
    type: doc.type,
    status: doc.status,
    priceCents: doc.priceCents,
    salePriceCents: doc.salePriceCents ?? null,
    effectiveCents: effectivePriceCents(doc),
    currency: byId.get(doc.storeId)?.currency ?? "",
    slug: doc.slug,
    sold: sold.get(doc._id) ?? 0,
    createdAt: doc.createdAt,
  }));
}

export type AdminEmailStats = {
  broadcasts30: number;
  sent30: number;
  failed30: number;
  bounced: number;
  complained: number;
  topComplaints: { storeId: string; storeSlug: string; complained: number; bounced: number; subscribed: number }[];
  recent: { id: string; storeSlug: string; subject: string; status: string; sentCount: number; recipientCount: number; createdAt: Date }[];
};

/** Broadcasts and list health across stores: who gets bounces and spam complaints. */
export async function adminEmailStats(now: Date = new Date()): Promise<AdminEmailStats> {
  const { broadcasts, subscribers, stores } = await collections();
  const since30 = new Date(now.getTime() - 30 * DAY_MS);
  const [counts, reasons, recentDocs] = await Promise.all([
    broadcasts.aggregate<{ _id: string; count: number; sent: number }>([{ $match: { createdAt: { $gte: since30 } } }, { $group: { _id: "$status", count: { $sum: 1 }, sent: { $sum: "$sentCount" } } }]).toArray(),
    subscribers
      .aggregate<{ _id: string; subscribed: number; bounced: number; complained: number }>([
        {
          $group: {
            _id: "$storeId",
            subscribed: { $sum: { $cond: [{ $eq: ["$status", "subscribed"] }, 1, 0] } },
            bounced: { $sum: { $cond: [{ $eq: ["$unsubscribeReason", "bounced"] }, 1, 0] } },
            complained: { $sum: { $cond: [{ $eq: ["$unsubscribeReason", "complained"] }, 1, 0] } },
          },
        },
        { $sort: { complained: -1, bounced: -1 } },
        { $limit: 200 },
      ])
      .toArray(),
    broadcasts.find({}, { projection: { storeId: 1, subject: 1, status: 1, sentCount: 1, recipientCount: 1, createdAt: 1 } }).sort({ createdAt: -1 }).limit(20).toArray(),
  ]);
  const storeIds = [...new Set([...reasons.slice(0, 10).map((row) => row._id), ...recentDocs.map((doc) => doc.storeId)])];
  const slugs = new Map((await stores.find({ _id: { $in: storeIds } }, { projection: { slug: 1 } }).toArray()).map((store) => [store._id, store.slug]));
  return {
    broadcasts30: counts.reduce((sum, row) => sum + row.count, 0),
    sent30: counts.reduce((sum, row) => sum + row.sent, 0),
    failed30: counts.find((row) => row._id === "failed")?.count ?? 0,
    bounced: reasons.reduce((sum, row) => sum + row.bounced, 0),
    complained: reasons.reduce((sum, row) => sum + row.complained, 0),
    topComplaints: reasons
      .filter((row) => row.complained + row.bounced > 0)
      .slice(0, 10)
      .map((row) => ({ storeId: row._id, storeSlug: slugs.get(row._id) ?? "", complained: row.complained, bounced: row.bounced, subscribed: row.subscribed })),
    recent: recentDocs.map((doc) => ({ id: doc._id, storeSlug: slugs.get(doc.storeId) ?? "", subject: doc.subject, status: doc.status, sentCount: doc.sentCount, recipientCount: doc.recipientCount, createdAt: doc.createdAt })),
  };
}

export type AdminHealth = {
  webhooks24h: { source: string; count: number }[];
  stuckBroadcasts: number;
  pendingUploads: number;
  unpaidOrders24h: number;
  database: { dataMb: number; storageMb: number; collections: number } | null;
  imagesMb: number;
  auditRecent: { action: string; storeId: string | null; storeName: string | null; at: Date }[];
  /** Order and call emails that failed in the last 24 hours. */
  emailFailures24h: number;
  /** The newest failed email and why it failed (from the email service), or null. */
  lastEmailFailure: { reason: string | null; at: Date; kind: string } | null;
};

/** Signs that something needs attention, and storage use. */
export async function adminHealth(now: Date = new Date()): Promise<AdminHealth> {
  const { webhookEvents, broadcasts, files, orders, mediaBlobs, auditLogs, stores, emailOutbox } = await collections();
  const db = await getDb();
  const since24 = new Date(now.getTime() - DAY_MS);
  const [hooks, stuck, pending, unpaid, stats, images, audit, emailFailures, lastEmailFailure] = await Promise.all([
    webhookEvents.aggregate<{ _id: string; count: number }>([{ $match: { processedAt: { $gte: since24 } } }, { $group: { _id: "$source", count: { $sum: 1 } } }]).toArray(),
    broadcasts.countDocuments({ status: "sending", updatedAt: { $lt: new Date(now.getTime() - 60 * 60 * 1000) } }),
    files.countDocuments({ status: "pending" }),
    orders.countDocuments({ status: { $in: ["pending", "failed"] }, createdAt: { $gte: since24 } }),
    db.stats().catch(() => null),
    mediaBlobs.aggregate<{ total: number }>([{ $group: { _id: null, total: { $sum: "$size" } } }]).toArray(),
    auditLogs.find({}, { projection: { action: 1, storeId: 1, at: 1 } }).sort({ at: -1 }).limit(15).toArray(),
    // Order emails that could not be sent (D-037): how many in a day, and why the last one failed.
    emailOutbox.countDocuments({ status: "failed", createdAt: { $gte: since24 } }),
    emailOutbox.findOne({ status: "failed" }, { projection: { lastError: 1, createdAt: 1, kind: 1 }, sort: { createdAt: -1 } }),
  ]);
  const mb = (bytes: unknown) => Math.round((Number(bytes) || 0) / 1024 / 1024);
  const storeIds = [...new Set(audit.map((row) => row.storeId).filter((id): id is string => typeof id === "string"))];
  const names = new Map((await stores.find({ _id: { $in: storeIds } }, { projection: { name: 1 } }).toArray()).map((store) => [store._id, store.name]));
  return {
    webhooks24h: hooks.map((row) => ({ source: row._id, count: row.count })),
    stuckBroadcasts: stuck,
    pendingUploads: pending,
    unpaidOrders24h: unpaid,
    database: stats ? { dataMb: mb(stats.dataSize), storageMb: mb(stats.storageSize), collections: Number(stats.collections) || 0 } : null,
    imagesMb: mb(images[0]?.total),
    auditRecent: audit.map((row) => ({ action: String(row.action), storeId: row.storeId, storeName: row.storeId ? (names.get(row.storeId) ?? null) : null, at: row.at })),
    emailFailures24h: emailFailures,
    lastEmailFailure: lastEmailFailure ? { reason: lastEmailFailure.lastError ?? null, at: lastEmailFailure.createdAt, kind: lastEmailFailure.kind } : null,
  };
}

/** Every creator store for the admin CSV (D-116), newest first, at most 5,000. */
export async function adminStoresForExport(now: Date = new Date()): Promise<AdminStoreRow[]> {
  const { stores } = await collections();
  const docs = await stores
    .find({ deletedAt: { $exists: false } }, { projection: { name: 1, slug: 1, ownerId: 1, isPublished: 1, planTier: 1, suspendedAt: 1, trialEndsAt: 1, foundingEndsAt: 1, billing: 1, stripeChargesEnabled: 1, "paypal.mode": 1, createdAt: 1 } })
    .sort({ createdAt: -1 })
    .limit(5000)
    .toArray();
  const emails = await ownerEmails(docs.map((doc) => doc.ownerId));
  return docs.map((doc) => ({ id: doc._id, name: doc.name, slug: doc.slug, ownerEmail: emails.get(doc.ownerId) ?? "", isPublished: doc.isPublished, access: accessOf(doc, now), stripeConnected: doc.stripeChargesEnabled || Boolean(doc.paypal), createdAt: doc.createdAt }));
}

export type AdminActivity = {
  /** Last 30 days (UTC), oldest first. */
  days: string[];
  signups: number[];
  orders: number[];
};

/** New stores and paid creator orders per day over the last 30 days (D-116), across the platform. */
export async function adminActivity(now: Date = new Date()): Promise<AdminActivity> {
  const { stores, orders } = await collections();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 29));
  const perDay = (field: "createdAt" | "paidAt") => ({ $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$" + field, timezone: "UTC" } }, count: { $sum: 1 } } });
  const [signupRows, orderRows] = await Promise.all([
    stores.aggregate<{ _id: string; count: number }>([{ $match: { createdAt: { $gte: start } } }, perDay("createdAt")]).toArray(),
    orders.aggregate<{ _id: string; count: number }>([{ $match: { $and: [salesMatch(), { paidAt: { $gte: start } }] } }, perDay("paidAt")]).toArray(),
  ]);
  const signupMap = new Map(signupRows.map((row) => [row._id, row.count]));
  const orderMap = new Map(orderRows.map((row) => [row._id, row.count]));
  const days: string[] = [];
  for (let index = 0; index < 30; index += 1) days.push(new Date(start.getTime() + index * DAY_MS).toISOString().slice(0, 10));
  return { days, signups: days.map((day) => signupMap.get(day) ?? 0), orders: days.map((day) => orderMap.get(day) ?? 0) };
}

/**
 * Of the creators whose free trial is over, the share now on a paid plan (D-116). A plan bought
 * during the trial counts only once that trial has ended; null while no trial has ended.
 */
export function trialConversion(overview: Pick<AdminOverview, "paidAfterTrial" | "paused">): number | null {
  const ended = overview.paidAfterTrial + overview.paused;
  return ended === 0 ? null : Math.round((overview.paidAfterTrial / ended) * 100);
}

export type AdminAuditRow = { id: string; at: Date; action: string; actor: string; storeId: string | null; storeName: string | null; meta: Record<string, string | number | boolean> };

/**
 * The audit log across the platform (D-116), newest first, 50 a page: optionally one action, or one
 * store. Actors are shown as "admin: <name>", "staff: <name>" (D-155), or "creator" / "system" (no
 * user ids or emails).
 */
export async function adminListAudit(options: { action?: string; storeId?: string; before?: Date } = {}): Promise<{ rows: AdminAuditRow[]; nextBefore: string | null }> {
  const { auditLogs, stores, adminUsers } = await collections();
  const filter = {
    ...(options.action ? { action: options.action as AuditLogDoc["action"] } : {}),
    ...(options.storeId ? { storeId: options.storeId } : {}),
    ...(options.before ? { at: { $lt: options.before } } : {}),
  };
  const docs = await auditLogs.find(filter).sort({ at: -1 }).limit(PAGE + 1).toArray();
  const page = docs.slice(0, PAGE);
  const ids = [...new Set(page.map((doc) => doc.storeId).filter((id): id is string => typeof id === "string"))];
  const names = new Map((await stores.find({ _id: { $in: ids } }, { projection: { name: 1 } }).toArray()).map((store) => [store._id, store.name]));
  const staffIds = [...new Set(page.map((doc) => doc.actorId).filter((id) => id.startsWith("staff:")).map((id) => id.slice(6)))];
  const staffNames = new Map(
    staffIds.length > 0 ? (await adminUsers.find({ _id: { $in: staffIds } }, { projection: { username: 1 } }).toArray()).map((user) => [user._id, user.username]) : [],
  );
  const actorOf = (actorId: string) => {
    if (actorId.startsWith("admin:")) return `admin: ${actorId.slice(6)}`;
    if (actorId.startsWith("staff:")) return `staff: ${staffNames.get(actorId.slice(6)) ?? "deleted user"}`;
    return actorId === "system" ? "system" : "creator";
  };
  return {
    rows: page.map((doc) => ({
      id: doc._id,
      at: doc.at,
      action: doc.action,
      actor: actorOf(doc.actorId),
      storeId: doc.storeId,
      storeName: doc.storeId ? (names.get(doc.storeId) ?? null) : null,
      meta: doc.meta,
    })),
    nextBefore: docs.length > PAGE ? (page.at(-1)?.at.toISOString() ?? null) : null,
  };
}
