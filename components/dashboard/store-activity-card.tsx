import { PeriodSwitch } from "@/components/dashboard/period-switch";
import { Card } from "@/components/ui/card";
import { STORE_STATS_SINCE } from "@/lib/config";
import { ACTIVITY_PERIODS, analyticsHref, type ActivityPeriod, type StoreStats } from "@/lib/store-stats/rules";

const SINCE = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(STORE_STATS_SINCE));

const TOTALS = [
  { field: "storeViews", label: "Store views" },
  { field: "productViews", label: "Product views" },
  { field: "buyClicks", label: "Buy clicks" },
] as const;

/** Store views, product views and Buy clicks (D-144). `stats` is null when they could not be loaded. */
export function StoreActivityStats({ stats }: { stats: StoreStats | null }) {
  if (!stats) {
    return (
      <p role="alert" className="text-sm text-danger">
        Couldn&apos;t load your store activity. Reload the page to try again.
      </p>
    );
  }
  const empty = TOTALS.every(({ field }) => stats[field] === 0);
  return (
    <div className="flex w-full flex-col gap-3">
      <dl className="grid w-full grid-cols-3 gap-2 sm:gap-3">
        {TOTALS.map(({ field, label }) => (
          <div key={field} className="flex min-w-0 flex-col-reverse justify-end gap-1 rounded-md border border-line p-3 text-center">
            <dt className="text-xs text-mute sm:text-sm">{label}</dt>
            <dd className="font-display text-h4 tabular-nums">{stats[field].toLocaleString("en")}</dd>
          </div>
        ))}
      </dl>
      {empty && <p className="text-sm text-ink">No activity yet. Share your store link to get your first views.</p>}
      <p className="text-xs text-mute">
        Counted since {SINCE}. Views are not unique people: opening a page again counts again. Your own views are left out while you are signed in.
      </p>
    </div>
  );
}

/** The Analytics page card, with a 30 / 90 day switch. */
export function StoreActivityCard({ stats, period, sources }: { stats: StoreStats | null; period: ActivityPeriod; sources: number }) {
  return (
    <Card className="gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="font-display text-h4">Store activity</h2>
          <p className="text-sm text-mute">Your public store and product pages in the last {period} days.</p>
        </div>
        <PeriodSwitch label="Period for store activity" periods={ACTIVITY_PERIODS} current={period} hrefFor={(days) => analyticsHref({ sources, activity: days })} />
      </div>
      <StoreActivityStats stats={stats} />
    </Card>
  );
}
