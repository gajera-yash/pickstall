import { AlertTriangle, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

import { AdminBarChart } from "@/components/admin/admin-chart";
import { AdminPageTitle, FilterLinks, MoneyValue, Stat, TestModeNote, approxUsdText, moneyList } from "@/components/admin/admin-ui";
import { CreatorFunnelSection } from "@/components/admin/creator-funnel";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAdmin } from "@/lib/admin/guard";
import { adminBilling } from "@/lib/admin/billing";
import { adminActivity, adminHealth, adminOverview, trialConversion } from "@/lib/admin/queries";
import { adminSalesSummary } from "@/lib/admin/sales";
import { ADMIN_PERIODS, averageCents, changeLabel, moneyOf, parsePeriod } from "@/lib/admin/sales-rules";
import { formatMoney } from "@/lib/products/money";

// Admin overview (D-104, rebuilt in D-153): what needs attention first, then sales for a chosen
// period against the period before it, the top creators and products, and the platform's numbers.
export default function AdminOverviewPage({ searchParams }: PageProps<"/admin">) {
  return (
    <>
      <AdminPageTitle title="Overview" description="The whole platform at a glance. Sales are creators' sales, paid into their own PayPal accounts, after refunds." />
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-lg" />}>
        <OverviewContent searchParams={searchParams} />
      </Suspense>
      <div className="mt-8">
        <Suspense fallback={<Skeleton className="h-64 w-full rounded-lg" />}>
          <CreatorFunnelSection />
        </Suspense>
      </div>
    </>
  );
}

const usd = (cents: number) => formatMoney(cents, "usd");
const count = (value: number) => value.toLocaleString("en");

async function OverviewContent({ searchParams }: Pick<PageProps<"/admin">, "searchParams">) {
  const [, raw] = await Promise.all([requireAdmin("overview"), searchParams]);
  const period = parsePeriod(raw.period);
  const [data, activity, billing, health, sales] = await Promise.all([adminOverview(), adminActivity(), adminBilling(), adminHealth(), adminSalesSummary(period)]);
  const conversion = trialConversion(data);
  const shortDays = activity.days.map((day) => day.slice(5));
  const { current, previous } = sales;
  const average = averageCents(current.netUsd.cents, current.orders);
  const previousAverage = averageCents(previous.netUsd.cents, previous.orders);

  const attention = [
    { count: billing.pastDue.length, text: billing.pastDue.length === 1 ? "plan payment past due" : "plan payments past due", href: "/admin/billing" },
    { count: health.emailFailures24h, text: health.emailFailures24h === 1 ? "order or call email failed in 24 hours" : "order or call emails failed in 24 hours", href: "/admin/health" },
    { count: health.stuckBroadcasts, text: health.stuckBroadcasts === 1 ? "broadcast stuck while sending" : "broadcasts stuck while sending", href: "/admin/emails" },
    { count: data.trialsEndingSoon, text: data.trialsEndingSoon === 1 ? "free trial ends within 7 days" : "free trials end within 7 days", href: "/admin/creators?state=trial" },
  ].filter((item) => item.count > 0);

  return (
    <div className="flex flex-col gap-6">
      <Attention items={attention} />
      {sales.testMode && <TestModeNote />}

      <section aria-labelledby="sales-title" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="sales-title" className="font-display text-h3">
            Sales, last {period} days
          </h2>
          <FilterLinks label="Period" current={String(period)} href={(value) => (value === "30" ? "/admin" : `/admin?period=${value}`)} options={ADMIN_PERIODS.map((days) => ({ value: String(days), label: `${days} days` }))} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Net sales" value={<MoneyValue rows={moneyOf(current.sales, "netCents")} usd={current.netUsd} />} hint={`${changeLabel(current.netUsd.cents, previous.netUsd.cents)} vs the ${period} days before (in USD)`} />
          <Stat label="Sales" value={count(current.orders)} hint={`${changeLabel(current.orders, previous.orders)} vs before · ${count(current.freeOrders)} free signups`} />
          <Stat label="Average sale" value={average === null ? "-" : usd(average)} hint={average === null || previousAverage === null ? "Approx. USD, after refunds" : `${changeLabel(average, previousAverage)} vs before · approx. USD`} />
          <Stat label="Refunds" value={moneyList(moneyOf(current.sales, "refundedCents"))} hint="Taken off the net sales" />
        </div>
      </section>

      <section aria-label="Top sellers" className="grid gap-4 xl:grid-cols-2">
        <TopList
          title={`Top creators, ${period} days`}
          empty="No sales in this period."
          rows={sales.topCreators.map((row) => ({ key: row.storeId, href: `/admin/creators/${row.storeId}`, name: row.name, sub: row.slug ? `@${row.slug}` : "", netUsd: row.netUsd, orders: row.orders }))}
        />
        <TopList
          title={`Top products, ${period} days`}
          empty="No sales in this period."
          rows={sales.topProducts.map((row) => ({ key: row.productId, href: `/admin/products?q=${encodeURIComponent(row.title.slice(0, 100))}`, name: row.title, sub: row.storeSlug ? `@${row.storeSlug}` : "", netUsd: row.netUsd, orders: row.orders }))}
        />
      </section>

      <section aria-label="Creators" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Creators" value={count(data.creators)} hint={`${data.signups7} new in 7 days · ${data.signups30} in 30 days`} />
        <Stat label="Live stores" value={count(data.liveStores)} />
        <Stat label="Paid plans" value={count(data.paid.starter + data.paid.pro)} hint={`Starter ${data.paid.starter} · Pro ${data.paid.pro}`} />
        <Stat label="MRR" value={billing.mrr.length ? moneyList(billing.mrr) : formatMoney(data.mrrCents, "usd")} hint={`Plan revenue this month: ${moneyList(billing.revenueThisMonth)}`} />
      </section>
      <section aria-label="Free periods" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="On free trial" value={count(data.trials)} hint={`${data.trialsEndingSoon} end within 7 days`} />
        <Stat label="Founding" value={count(data.founding)} />
        <Stat label="Paused" value={count(data.paused)} hint={`Trial over, no plan · ${conversion === null ? "no trials ended yet" : `${conversion}% of ended trials now pay`}`} />
        <Stat label="Subscribed emails" value={count(data.subscribers)} hint={`${data.broadcasts30} broadcasts in 30 days`} />
      </section>
      <section aria-label="Last 30 days" className="grid gap-4 xl:grid-cols-2">
        <Card className="gap-3">
          <h2 className="font-display text-h4">New creators, 30 days</h2>
          <AdminBarChart title="New creators per day" labels={shortDays} values={activity.signups} format={count} />
        </Card>
        <Card className="gap-3">
          <h2 className="font-display text-h4">Creator sales per day, 30 days</h2>
          <AdminBarChart title="Sales per day" labels={shortDays} values={activity.orders} format={count} />
        </Card>
      </section>
      <section aria-label="All time" className="grid gap-3 sm:grid-cols-3">
        <Stat label="Net sales, all time" value={<MoneyValue rows={moneyOf(sales.allTime.sales, "netCents")} usd={sales.allTime.netUsd} />} />
        <Stat label="Sales, all time" value={count(sales.allTime.orders)} />
        <Stat label="Refunds, all time" value={moneyList(data.refundsAll)} />
      </section>
    </div>
  );
}

function Attention({ items }: { items: { count: number; text: string; href: string }[] }) {
  if (items.length === 0) {
    return (
      <p className="flex items-center gap-2 rounded-md border border-line bg-surface px-4 py-3 text-sm text-mute">
        <CheckCircle2 aria-hidden="true" className="size-4 text-mint" />
        Nothing needs your attention right now.
      </p>
    );
  }
  return (
    <section aria-labelledby="attention-title" className="flex flex-col gap-2 rounded-lg border border-danger bg-danger-soft p-4">
      <h2 id="attention-title" className="flex items-center gap-2 font-semibold text-danger">
        <AlertTriangle aria-hidden="true" className="size-4" />
        Needs attention
      </h2>
      <ul className="flex flex-col gap-1 text-sm">
        {items.map((item) => (
          <li key={item.text}>
            <Link href={item.href} className="font-semibold text-ink underline underline-offset-4 hover:text-danger">
              {count(item.count)} {item.text}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function TopList({ title, empty, rows }: { title: string; empty: string; rows: { key: string; href: string; name: string; sub: string; netUsd: number; orders: number }[] }) {
  return (
    <Card className="gap-3">
      <h2 className="font-display text-h4">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-mute">{empty}</p>
      ) : (
        <ol className="flex flex-col divide-y divide-line">
          {rows.map((row, index) => (
            <li key={row.key} className="flex items-center gap-3 py-2">
              <span className="w-5 text-sm font-semibold text-mute tabular-nums">{index + 1}</span>
              <Link href={row.href} className="flex min-w-0 flex-1 flex-col hover:underline">
                <span className="truncate font-semibold">{row.name || "Untitled"}</span>
                {row.sub && <span className="truncate text-xs text-mute">{row.sub}</span>}
              </Link>
              <span className="flex flex-col items-end text-sm tabular-nums">
                <span className="font-semibold">{approxUsdText({ cents: row.netUsd, complete: true })}</span>
                <span className="text-xs text-mute">{count(row.orders)} {row.orders === 1 ? "sale" : "sales"}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
