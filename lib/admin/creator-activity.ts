import "server-only";

import { laterOf, lastSignIns, storeProgress } from "@/lib/admin/setup-funnel";
import { storeStage, type StoreProgress, type StoreStage } from "@/lib/admin/setup-funnel-rules";
import { AUDIT_LABELS } from "@/lib/audit/labels";
import { collections } from "@/lib/db/collections";
import { formatMoney } from "@/lib/products/money";

// One creator's setup progress and what they did on the platform (D-162). Admin only: call behind
// requireAdmin("creators") with a store id from the URL, checked as a UUID by the page.

export type ActivityEvent = { at: Date; label: string; detail: string | null; kind: "account" | "store" | "product" | "payments" | "sale" | "plan" };

export type CreatorActivity = {
  progress: StoreProgress;
  stage: StoreStage;
  lastActive: Date | null;
  /** Dashboard last opened (null before D-162), and last sign-in, shown apart. */
  lastDashboard: Date | null;
  lastSignIn: Date | null;
  events: ActivityEvent[];
};

const EVENT_MAX = 40;

function kindOf(action: string): ActivityEvent["kind"] {
  if (action.startsWith("product.")) return "product";
  if (action.startsWith("paypal.") || action.startsWith("stripe.")) return "payments";
  if (action.startsWith("plan.")) return "plan";
  if (action.startsWith("store.")) return "store";
  return "account";
}

export async function creatorActivity(storeId: string): Promise<CreatorActivity | null> {
  const { stores, auditLogs, orders, products } = await collections();
  const store = await stores.findOne(
    { _id: storeId },
    { projection: { name: 1, slug: 1, ownerId: 1, createdAt: 1, profileSavedAt: 1, isPublished: 1, publishedAt: 1, stripeChargesEnabled: 1, "paypal.connectedAt": 1, lastActiveAt: 1 } },
  );
  if (!store) return null;
  const [progressMap, signIns, logs, sales, productTitles] = await Promise.all([
    storeProgress([store]),
    lastSignIns([store.ownerId]),
    // The creator's own actions (by owner, or on the store), not the admin's: those are in the audit log.
    auditLogs
      .find({ $or: [{ storeId }, { actorId: store.ownerId }], action: { $not: /^admin\./ } }, { projection: { action: 1, meta: 1, at: 1 } })
      .sort({ at: -1 })
      .limit(EVENT_MAX)
      .toArray(),
    orders.find({ storeId, status: { $in: ["paid", "refunded"] }, bumpOf: { $in: [null] } }, { projection: { item: 1, totalCents: 1, currency: 1, status: 1, provider: 1, createdAt: 1 } }).sort({ createdAt: -1 }).limit(10).toArray(),
    products.find({ storeId }, { projection: { title: 1 } }).limit(200).toArray(),
  ]);
  const titles = new Map(productTitles.map((product) => [product._id, product.title]));
  const progress = progressMap.get(storeId) as StoreProgress;
  const events: ActivityEvent[] = [
    { at: store.createdAt, label: "Signed up", detail: null, kind: "account" },
    ...logs.map((log) => {
      const productId = typeof log.meta.productId === "string" ? log.meta.productId : null;
      return { at: log.at, label: AUDIT_LABELS[log.action] ?? log.action, detail: productId ? (titles.get(productId) ?? "a deleted product") : null, kind: kindOf(log.action) };
    }),
    ...sales.map((order) => ({
      at: order.createdAt,
      // Development test payments are not real sales (the setup steps skip them too).
      label: `${order.provider === "mock" ? "Test sale" : "Sale"}${order.status === "refunded" ? " (refunded)" : ""}`,
      detail: `${order.item.title} · ${formatMoney(order.totalCents, order.currency)}`,
      kind: "sale" as const,
    })),
  ];
  events.sort((a, b) => b.at.getTime() - a.at.getTime());
  const now = new Date();
  const lastSignIn = signIns.get(store.ownerId) ?? null;
  return {
    progress,
    stage: storeStage(progress, now),
    lastDashboard: store.lastActiveAt ?? null,
    lastSignIn,
    lastActive: laterOf(store.lastActiveAt, lastSignIn),
    events: events.slice(0, EVENT_MAX),
  };
}
