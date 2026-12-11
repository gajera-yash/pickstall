import { CreditCard } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

import { AdminBarChart } from "@/components/admin/admin-chart";
import { AdminPageTitle, FilterLinks, PlanBadge, Stat, moneyList } from "@/components/admin/admin-ui";
import { ImportInvoicesButton } from "@/components/admin/import-invoices-button";
import { formatDay } from "@/components/dashboard/orders-ui";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { adminBilling, adminSubscriptions } from "@/lib/admin/billing";
import { SUB_FILTERS, SUB_FILTER_LABELS, rateText, subFilterOf } from "@/lib/admin/subscription-rules";
import { withQuery } from "@/lib/orders/params";
import { requireAdmin } from "@/lib/admin/guard";
import { formatMoney } from "@/lib/products/money";

// Platform billing (D-116): what creators pay Pickstall for plans, on our own Stripe account. MRR
// comes from active subscriptions at their Stripe price; revenue from saved paid plan invoices.
export default function AdminBillingPage({ searchParams }: PageProps<"/admin/billing">) {
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <AdminPageTitle title="Billing" description="Plan subscriptions and what creators paid Pickstall. This is platform revenue, not creators' sales." />
        <ImportInvoicesButton />
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-lg" />}>
        <BillingContent />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-lg" />}>
        <SubscriptionsContent searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const usd = (cents: number) => formatMoney(cents, "usd");

async function BillingContent() {
  await requireAdmin("billing");
  const data = await adminBilling();

  return (
    <div className="flex flex-col gap-6">
      <section aria-label="Recurring revenue" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="MRR" value={moneyList(data.mrr)} hint="Active and past-due plans, monthly" />
        <Stat label="ARR" value={data.mrr.length ? `${data.mrrUsd.complete ? "" : "≥ "}${usd(data.mrrUsd.cents * 12)}` : "-"} hint={data.mrr.some((row) => row.currency !== "usd") ? "MRR × 12, other currencies in approx. USD" : "MRR × 12"} />
        <Stat label="Active plans" value={(data.active.starter + data.active.pro).toLocaleString("en")} hint={`Starter ${data.active.starter} · Pro ${data.active.pro}`} />
        <Stat label="New this month" value={data.newThisMonth.toLocaleString("en")} hint={`${data.canceled30} cancelled in 30 days`} />
      </section>
      <section aria-label="Revenue" className="grid gap-3 sm:grid-cols-3">
        <Stat label="Revenue this month" value={moneyList(data.revenueThisMonth)} />
        <Stat label="Revenue all time" value={moneyList(data.revenueAll)} />
        <Stat label="Plan payments" value={data.payments.toLocaleString("en")} hint="Paid invoices saved" />
      </section>

      <Card className="gap-3">
        <h2 className="font-display text-h4">Revenue by month (approx. USD)</h2>
        <AdminBarChart title="Plan revenue by month" labels={data.months.map((month) => month.label)} values={data.months.map((month) => month.cents)} format={usd} />
      </Card>

      {data.pastDue.length > 0 && (
        <Card className="gap-3">
          <h2 className="font-display text-h4">Payment problems</h2>
          <p className="text-sm text-mute">The payment service is retrying these payments. The creator keeps their plan while it does.</p>
          <ul className="flex flex-col divide-y divide-line rounded-md border border-line">
            {data.pastDue.map((row) => (
              <li key={row.storeId} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <Link href={`/admin/creators/${row.storeId}`} className="font-semibold hover:underline">
                  {row.name} <span className="font-normal text-mute">@{row.slug}</span>
                </Link>
                <span className="flex items-center gap-2 text-sm text-mute">
                  <Badge variant="danger">{row.plan ?? "plan"} past due</Badge>
                  since {formatDay(row.since)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-h4">Latest plan payments</h2>
          <Link href="/admin/billing/export" className="text-sm font-semibold text-blue underline underline-offset-4" prefetch={false}>
            Download CSV
          </Link>
        </div>
        {data.recent.length === 0 ? (
          <EmptyState icon={CreditCard} title="No plan payments yet">
            Paid plan payments appear here as PayPal confirms them (older Stripe invoices can be imported with the button above).
          </EmptyState>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Store</TableHead>
                <TableHead>Plan</TableHead>
                <TableHead>Paid</TableHead>
                <TableHead numeric>Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.recent.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>
                    {row.storeId ? (
                      <Link href={`/admin/creators/${row.storeId}`} className="font-semibold hover:underline">
                        {row.storeName}
                      </Link>
                    ) : (
                      <span className="text-mute">{row.storeName}</span>
                    )}
                  </TableCell>
                  <TableCell className="capitalize">{row.plan ?? "-"}</TableCell>
                  <TableCell className="text-mute">{formatDay(row.paidAt)}</TableCell>
                  <TableCell numeric>{formatMoney(row.amountCents, row.currency)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </div>
  );
}

/** "12 days" or "today", for a plan's end or next bill. */
function daysText(days: number | null): string {
  if (days === null) return "no end date";
  if (days <= 0) return "ended";
  return days === 1 ? "1 day" : `${days} days`;
}

// Subscriptions (D-162): every store's plan state, the headline rates, and the stores in one state.
async function SubscriptionsContent({ searchParams }: Pick<PageProps<"/admin/billing">, "searchParams">) {
  const [, raw] = await Promise.all([requireAdmin("billing"), searchParams]);
  const filter = subFilterOf(raw.sub);
  const data = await adminSubscriptions(filter);
  const href = (value: string | undefined) => withQuery("/admin/billing", { sub: value && value !== "all" ? value : undefined });

  return (
    <section aria-labelledby="admin-subscriptions" id="subscriptions" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="admin-subscriptions" className="font-display text-h3">
          Subscriptions
        </h2>
        <p className="text-sm text-mute">Every store&apos;s plan right now. Pick a group to see who is in it.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Trial to paid" value={rateText(data.trialToPaid)} hint={`Of ${data.endedTrials.toLocaleString("en")} ended trials (founding not counted)`} />
        <Stat label="Churn, 30 days" value={rateText(data.churn30)} hint="Cancelled out of paying plans" />
        <Stat label="MRR Starter" value={moneyList(data.mrrByPlan.starter)} hint={`${data.counts.paid.toLocaleString("en")} paying in total`} />
        <Stat label="MRR Pro" value={moneyList(data.mrrByPlan.pro)} hint={`${data.counts.trial_ending.toLocaleString("en")} trials end within 7 days`} />
      </div>
      <FilterLinks
        label="Show"
        current={filter === "all" ? undefined : filter}
        href={href}
        options={SUB_FILTERS.map((value) => ({ value: value === "all" ? undefined : value, label: `${SUB_FILTER_LABELS[value]} (${data.counts[value].toLocaleString("en")})` }))}
      />
      {data.rows.length === 0 ? (
        <EmptyState icon={CreditCard} title="Nobody in this group">
          Pick another group above.
        </EmptyState>
      ) : (
        <Card className="gap-0 p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Store</TableHead>
                <TableHead>Plan</TableHead>
                <TableHead>Per month</TableHead>
                <TableHead>Ends or renews in</TableHead>
                <TableHead>Paid in total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>
                    <Link href={`/admin/creators/${row.id}`} className="font-semibold hover:underline">
                      {row.name}
                    </Link>
                    <div className="text-xs text-mute">@{row.slug} · joined {formatDay(row.createdAt)}</div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-1">
                      <PlanBadge access={row.access} />
                      {row.access.cancelsAtPeriodEnd && <Badge variant="soon">Cancelling</Badge>}
                    </div>
                  </TableCell>
                  <TableCell className="text-sm tabular-nums">{row.monthly ? formatMoney(row.monthly.cents, row.monthly.currency) : "-"}</TableCell>
                  <TableCell className="text-sm whitespace-nowrap">{daysText(row.access.daysLeft)}</TableCell>
                  <TableCell className="text-sm tabular-nums">{row.paidAll.length ? moneyList(row.paidAll) : "-"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {data.rowsTotal > data.rows.length && <p className="border-t border-line px-4 py-2 text-xs text-mute">Showing the first {data.rows.length} of {data.rowsTotal.toLocaleString("en")}.</p>}
        </Card>
      )}
    </section>
  );
}
