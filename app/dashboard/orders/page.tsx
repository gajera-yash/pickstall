import type { Metadata } from "next";
import { Search, ShoppingBag, UserRound } from "lucide-react";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";

import { CopyButton, DetailsSheet } from "@/components/dashboard/details-sheet";
import { Answers, DetailList, DetailSection, ListCard, ListToolbar, OrderBadges, formatDay, orderNumber } from "@/components/dashboard/orders-ui";
import { ExportButton } from "@/components/dashboard/export-button";
import { PageHeader } from "@/components/dashboard/page-header";
import { CancelCallButton } from "@/components/dashboard/cancel-call-button";
import { LicenseRevokeButton } from "@/components/dashboard/license-revoke-button";
import { RefundButton } from "@/components/dashboard/refund-button";
import { UpcomingCalls } from "@/components/dashboard/upcoming-calls";
import { ResendEmailButton } from "@/components/dashboard/resend-email-button";
import { PageTour } from "@/components/tours/tour-provider";
import { LocalDateTime } from "@/components/dashboard/local-date-time";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { findOrderCall, listUpcomingCalls, type OrderCall } from "@/lib/coaching/calls";
import { formatCallTime } from "@/lib/coaching/ics";
import { requireUnlockedCreator } from "@/lib/dashboard/setup-gate";
import { countOrdersByStatus, findOrderDetail, listOrders, type OrderDetail, type OrderRow } from "@/lib/orders/creator-queries";
import { ORDER_STATUSES, parseOrderParams, withQuery, type OrderParams } from "@/lib/orders/params";
import { licenseForStoreOrder } from "@/lib/licenses/queries";
import { formatMoney } from "@/lib/products/money";
import { listProducts } from "@/lib/products/queries";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Orders" };

// Orders (PRD F8): every order of the store with its status, newest first, as a table (cards on
// phones) with status tabs, search, a product filter and CSV export. A row opens the order in a
// drawer through `?order=`. Orders paid with test keys are labelled "Test" (D-141). The store
// always comes from the session, never the URL.
const LICENSE_STATUS = {
  active: "Valid. The verify API accepts it.",
  revoked: "Revoked by you. The verify API refuses it.",
  refunded: "Not valid: the order was refunded.",
} as const;

export default function OrdersPage({ searchParams }: PageProps<"/dashboard/orders">) {
  return (
    <>
      <PageHeader title="Orders" description="Every purchase from your store, with its status and the buyer's answers." />
      <Suspense fallback={<Skeleton className="h-72 w-full rounded-lg" />}>
        <OrdersContent searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const LABELS: Record<string, string> = { all: "All", paid: "Paid", pending: "Pending", refunded: "Refunded", failed: "Failed" };
const PATH = "/dashboard/orders";

const listHref = (params: OrderParams, extra: { before?: string; order?: string } = {}) =>
  withQuery(PATH, { status: params.status, q: params.q, product: params.product, before: extra.before ?? params.before?.toISOString(), order: extra.order });

async function OrdersContent({ searchParams }: Pick<PageProps<"/dashboard/orders">, "searchParams">) {
  const [{ store }, raw] = await Promise.all([requireUnlockedCreator(PATH), searchParams]);
  const params = parseOrderParams(raw);
  const filtered = Boolean(params.q || params.product);
  const [page, allCounts, filteredCounts, products, calls] = await Promise.all([
    listOrders(store.id, params),
    countOrdersByStatus(store.id),
    filtered ? countOrdersByStatus(store.id, params) : null,
    listProducts(store.id),
    listUpcomingCalls(store.id).catch(() => []),
  ]);
  const sum = (counts: typeof allCounts) => ORDER_STATUSES.reduce((total, status) => total + counts[status], 0);
  // The tabs count what the list shows (QA #58); "No orders yet" is about the whole store.
  const counts = filteredCounts ?? allCounts;
  const total = sum(counts);

  if (sum(allCounts) === 0) {
    return (
      <EmptyState
        icon={ShoppingBag}
        title="No orders yet"
        action={
          <Button asChild variant="secondary" className="mt-1">
            <Link href="/dashboard#get-started">Finish setting up your store</Link>
          </Button>
        }
      >
        Orders show up here the moment someone buys. Publish your store and share your link to get your first sale.
      </EmptyState>
    );
  }

  const tabs = [{ key: "all", count: total }, ...ORDER_STATUSES.map((key) => ({ key, count: counts[key] }))];
  const filtersOnly = { status: params.status, q: params.q, product: params.product };
  const closeHref = listHref(params);

  return (
    <div className="flex flex-col gap-4">
      <UpcomingCalls calls={calls} hrefFor={(id) => listHref(params, { order: id })} />

      <nav aria-label="Order status" className="border-b border-line">
        <div className="-mb-px flex gap-1 overflow-x-auto">
        {tabs.map(({ key, count }) => {
          const active = (params.status ?? "all") === key;
          return (
            <Link
              key={key}
              href={withQuery(PATH, { status: key === "all" ? undefined : key, q: params.q, product: params.product })}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-semibold transition-colors duration-(--dur-fast)",
                active ? "border-blue text-ink" : "border-transparent text-mute hover:text-ink",
              )}
            >
              {LABELS[key]}
              <span className={cn("rounded-full px-1.5 text-xs tabular-nums", active ? "bg-blue-soft text-ink" : "bg-bg-subtle text-mute")}>{count}</span>
            </Link>
          );
        })}
        </div>
      </nav>

      <PageTour id="orders" />
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between" data-tour="orders-filters">
        <ListToolbar action={PATH} q={params.q} product={params.product} products={products.map((item) => ({ id: item._id, title: item.title }))} keep={{ status: params.status }} searchLabel="Search orders" />
        <div data-tour="orders-export" className="self-start lg:self-auto">
          <ExportButton href={withQuery(`${PATH}/export`, filtersOnly)} />
        </div>
      </div>

      {page.orders.length === 0 ? (
        <EmptyState icon={Search} title="No matching orders">
          Try another status, product or search.
        </EmptyState>
      ) : (
        <ListCard>
          <OrdersTable orders={page.orders} hrefFor={(id) => listHref(params, { order: id })} />
        </ListCard>
      )}

      {page.nextBefore && (
        <Button asChild variant="secondary" className="self-center">
          <Link href={listHref(params, { before: page.nextBefore })}>Load more</Link>
        </Button>
      )}

      {/* A link whose order id is not even an id: say so, as for an unknown order. */}
      {raw.order && !params.order && <OrderNotFound closeHref={closeHref} />}
      {params.order && (
        <Suspense
          key={params.order}
          fallback={
            <DetailsSheet closeHref={closeHref} title="Order">
              <Skeleton className="h-48 w-full rounded-md" />
            </DetailsSheet>
          }
        >
          <OrderDrawer storeId={store.id} orderId={params.order} closeHref={closeHref} />
        </Suspense>
      )}
    </div>
  );
}

function OrdersTable({ orders, hrefFor }: { orders: OrderRow[]; hrefFor: (id: string) => string }) {
  return (
    <>
      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Date</TableHead>
              <TableHead>Order</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Product</TableHead>
              <TableHead>Status</TableHead>
              <TableHead numeric>Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {orders.map((order) => (
              <TableRow key={order.id} className="relative cursor-pointer">
                <TableCell className="whitespace-nowrap text-mute">{formatDay(order.createdAt)}</TableCell>
                <TableCell>
                  {/* The link covers the whole row, so any click on it opens the order. */}
                  <Link
                    href={hrefFor(order.id)}
                    scroll={false}
                    aria-label={`Order ${orderNumber(order.id)} from ${order.buyerName}`}
                    className="font-mono text-xs font-semibold text-ink after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:rounded-sm focus-visible:after:ring-2 focus-visible:after:ring-blue"
                  >
                    {orderNumber(order.id)}
                  </Link>
                </TableCell>
                <TableCell className="max-w-56">
                  <span className="block truncate font-semibold">{order.buyerName}</span>
                  <span className="block truncate text-xs text-mute">{order.buyerEmail}</span>
                </TableCell>
                <TableCell className="max-w-56">
                  <span className="block truncate">{order.title}</span>
                </TableCell>
                <TableCell>
                  <OrderBadges status={order.status} test={order.test} />
                </TableCell>
                <TableCell numeric className="font-semibold">
                  {formatMoney(order.totalCents, order.currency)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <ul className="divide-y divide-line md:hidden">
        {orders.map((order) => (
          <li key={order.id}>
            <Link href={hrefFor(order.id)} scroll={false} className="flex flex-col gap-1.5 px-4 py-3 hover:bg-bg-subtle focus-visible:bg-bg-subtle focus-visible:outline-none">
              <span className="flex items-start justify-between gap-3">
                <span className="min-w-0 truncate font-semibold">{order.title}</span>
                <span className="shrink-0 font-semibold tabular-nums">{formatMoney(order.totalCents, order.currency)}</span>
              </span>
              <span className="truncate text-sm text-mute">
                {order.buyerName} · {formatDay(order.createdAt)}
              </span>
              <OrderBadges status={order.status} test={order.test} />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Where the buyer's access email stands, in plain words. */
const CALL_STATUS: Record<OrderCall["status"], string> = {
  held: "Waiting for payment",
  confirmed: "Booked",
  released: "Not booked (payment did not go through)",
  conflict: "Needs a new time: this time was taken before the payment arrived",
  cancelled: "Cancelled",
};

/** A coaching order's call (D-086): its time in the coach's zone, its state, and "Cancel call". */
function CallSection({ orderId, call, amount, paid, orderPaid, provider }: { orderId: string; call: OrderCall; amount: string; paid: boolean; orderPaid: boolean; provider: string }) {
  const cancellable = orderPaid && (call.status === "confirmed" || call.status === "conflict");
  return (
    <DetailSection title="Call">
      <DetailList
        rows={[
          { label: "When", value: formatCallTime(call.start, call.end, call.timeZone) },
          { label: "Status", value: CALL_STATUS[call.status] },
        ]}
      />
      {call.status === "conflict" && <p className="text-sm text-mute">Email the buyer to agree a new time, or cancel and refund the call.</p>}
      {cancellable && <CancelCallButton orderId={orderId} amount={amount} paid={paid} provider={provider} />}
    </DetailSection>
  );
}

function accessEmailLabel(email: OrderDetail["accessEmail"]): ReactNode {
  if (!email) return "Not sent";
  if (email.status === "sent") return email.sentAt ? <>Sent <LocalDateTime date={email.sentAt} /></> : "Sent";
  if (email.status === "sending") return "Sending";
  return "Not delivered";
}

const PAID_WITH: Record<OrderRow["provider"], string> = { paypal: "PayPal", stripe: "Stripe", mock: "Test payment", free: "Free product" };

/** How the order was paid, or why it was not. */
function paymentLabel(order: OrderDetail): string {
  if (order.provider === "free") return order.coupon ? "Free with coupon" : PAID_WITH.free;
  if (order.paidAt) return PAID_WITH[order.provider];
  return `${order.status === "failed" ? "Payment failed" : "Not paid yet"} (${PAID_WITH[order.provider]})`;
}

function OrderNotFound({ closeHref }: { closeHref: string }) {
  return (
    <DetailsSheet closeHref={closeHref} title="Order not found">
      <p className="text-sm text-mute">This order doesn&apos;t exist or isn&apos;t from your store.</p>
    </DetailsSheet>
  );
}

async function OrderDrawer({ storeId, orderId, closeHref }: { storeId: string; orderId: string; closeHref: string }) {
  const [order, call, license] = await Promise.all([findOrderDetail(storeId, orderId), findOrderCall(storeId, orderId).catch(() => null), licenseForStoreOrder(storeId, orderId).catch(() => null)]);
  if (!order) {
    return <OrderNotFound closeHref={closeHref} />;
  }

  const money = (cents: number) => formatMoney(cents, order.currency);
  const saleDiscountCents = order.discountCents - (order.coupon?.discountCents ?? 0);
  return (
    <DetailsSheet closeHref={closeHref} title={`Order ${orderNumber(order.id)}`} description={<LocalDateTime date={order.createdAt} />}>
      <div className="flex flex-col gap-2">
        <p className="font-display text-h2 tabular-nums">{money(order.totalCents)}</p>
        <OrderBadges status={order.status} test={order.test} />
      </div>

      <DetailSection title="Product">
        <p className="font-semibold break-words">{order.title}</p>
      </DetailSection>

      {call && <CallSection orderId={order.id} call={call} amount={money(order.totalCents)} paid={order.refundable} orderPaid={order.status === "paid"} provider={order.provider} />}

      <DetailSection title="Payment">
        <DetailList
          rows={[
            ...(order.bump
              ? [
                  { label: order.title, value: money(order.subtotalCents - order.bump.priceCents), numeric: true },
                  { label: `Order bump: ${order.bump.title}`, value: money(order.bump.priceCents), numeric: true },
                ]
              : [{ label: "Price", value: money(order.subtotalCents), numeric: true }]),
            // discountCents holds the sale discount and the coupon together, so each gets its own line.
            ...(saleDiscountCents > 0 ? [{ label: "Sale discount", value: `−${money(saleDiscountCents)}`, numeric: true }] : []),
            ...(order.coupon ? [{ label: `Coupon ${order.coupon.code}`, value: `−${money(order.coupon.discountCents)}`, numeric: true }] : []),
            { label: "Total", value: money(order.totalCents), numeric: true },
            { label: order.paidAt ? "Paid with" : "Payment", value: paymentLabel(order) },
            { label: "Paid on", value: order.paidAt ? <LocalDateTime date={order.paidAt} /> : "Not paid" },
            ...(order.refundedAt ? [{ label: "Refunded on", value: <LocalDateTime date={order.refundedAt} /> }] : []),
            ...(order.amountRefundedCents > 0 ? [{ label: "Refunded", value: money(order.amountRefundedCents), numeric: true }] : []),
          ]}
        />
        {order.refundable &&
          (order.refundRequestedAt ? (
            <p className="text-sm text-mute">Refund requested. It shows here as refunded once {PAID_WITH[order.provider]} confirms it, usually within a minute.</p>
          ) : (
            <RefundButton orderId={order.id} amount={money(order.totalCents)} provider={order.provider} />
          ))}
      </DetailSection>

      <DetailSection title="Customer">
        <DetailList
          rows={[
            { label: "Name", value: order.buyerName },
            {
              label: "Email",
              value: (
                <span className="flex items-center justify-end gap-1">
                  <span className="min-w-0 break-all">{order.buyerEmail}</span>
                  <CopyButton value={order.buyerEmail} label="Copy email" />
                </span>
              ),
            },
            ...(order.buyerPhone ? [{ label: "Phone", value: order.buyerPhone }] : []),
          ]}
        />
        {/* A test order that no longer counts has no page under Customers. */}
        {order.status === "paid" && order.counted && (
          <Button asChild variant="secondary" size="sm" className="self-start">
            <Link href={withQuery("/dashboard/customers", { customer: order.id })}>
              <UserRound aria-hidden="true" className="size-4" />
              View customer
            </Link>
          </Button>
        )}
      </DetailSection>

      {order.status === "paid" && (
        <DetailSection title="Delivery">
          <DetailList
            rows={[
              { label: "Access email", value: accessEmailLabel(order.accessEmail) },
              { label: "Downloads used", value: order.downloadLimit ? `${order.accessCount} of ${order.downloadLimit}` : `${order.accessCount} (no limit)`, numeric: true },
            ]}
          />
          {order.accessEmail?.status !== "sent" && order.accessEmail?.status !== "sending" && (
            <>
              <p className="text-sm text-mute">The email with the buyer&apos;s access link could not be sent. Send it again, and if it still fails, contact Pickstall support.</p>
              <ResendEmailButton orderId={order.id} />
            </>
          )}
          {order.accessEmail?.status === "sent" && <p className="text-sm text-mute">If the buyer can&apos;t find it, ask them to check their spam folder.</p>}
        </DetailSection>
      )}

      {license && (
        <DetailSection title="License key">
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 rounded-md bg-bg-subtle px-3 py-2 font-mono text-sm break-all">{license.key}</code>
            <CopyButton value={license.key} label="Copy key" />
          </div>
          <p className="text-sm text-mute">{LICENSE_STATUS[license.status]}</p>
          {license.status !== "refunded" && <LicenseRevokeButton orderId={order.id} revoked={license.status === "revoked"} />}
        </DetailSection>
      )}

      <DetailSection title="Checkout answers">
        <Answers answers={order.answers} />
      </DetailSection>
    </DetailsSheet>
  );
}
