import { Filter } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

import { AdminPageTitle, FilterLinks, Stat } from "@/components/admin/admin-ui";
import { CreatorsTabs } from "@/components/admin/creators-tabs";
import { formatDay, ListCard } from "@/components/dashboard/orders-ui";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAdmin } from "@/lib/admin/guard";
import { setupFunnel } from "@/lib/admin/setup-funnel";
import {
  FUNNEL_PERIODS,
  FUNNEL_PERIOD_LABELS,
  SETUP_STEP_LABELS,
  SETUP_STEP_STUCK,
  agoText,
  funnelPeriodOf,
  percentOf,
  setupStepOf,
  type FunnelPeriod,
  type SetupStep,
} from "@/lib/admin/setup-funnel-rules";
import { withQuery } from "@/lib/orders/params";

const PATH = "/admin/creators/funnel";

// Setup funnel (D-162): how far creators who signed up in a period got, and who is stuck at each step.
export default function AdminSetupFunnelPage({ searchParams }: PageProps<"/admin/creators/funnel">) {
  return (
    <>
      <AdminPageTitle title="Creators" description="Where new creators get stuck while setting up, and who to help first." />
      <CreatorsTabs current={PATH} />
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-lg" />}>
        <FunnelContent searchParams={searchParams} />
      </Suspense>
    </>
  );
}

function funnelHref(period: FunnelPeriod, step: SetupStep | "complete" | null): string {
  return withQuery(PATH, { period: period === "30" ? undefined : period, step: step ?? undefined });
}

async function FunnelContent({ searchParams }: Pick<PageProps<"/admin/creators/funnel">, "searchParams">) {
  const [, raw] = await Promise.all([requireAdmin("creators"), searchParams]);
  const period = funnelPeriodOf(raw.period);
  const step = setupStepOf(raw.step);
  const now = new Date();
  const funnel = await setupFunnel(period, step, now);

  return (
    <div className="flex flex-col gap-5">
      <FilterLinks label="Signed up" current={period} href={(value) => funnelHref((value as FunnelPeriod) ?? "30", step)} options={FUNNEL_PERIODS.map((value) => ({ value, label: FUNNEL_PERIOD_LABELS[value] }))} />

      {funnel.signups === 0 ? (
        <EmptyState icon={Filter} title="No signups in this period">Pick a longer period to see how creators are doing.</EmptyState>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="Signed up" value={funnel.signups.toLocaleString("en")} />
            <Stat label="Finished every step" value={funnel.complete.toLocaleString("en")} hint={`${percentOf(funnel.complete, funnel.signups)} of signups`} />
            <Stat label="Live stores" value={(funnel.steps.find((row) => row.step === "published")?.reached ?? 0).toLocaleString("en")} hint={`${percentOf(funnel.steps.find((row) => row.step === "published")?.reached ?? 0, funnel.signups)} of signups`} />
          </div>

          <ListCard>
            <div className="flex flex-col gap-1 p-4 sm:p-5">
              <h2 className="font-display text-h4">Steps</h2>
              <p className="text-sm text-mute">The bar is how many signups did the step. &quot;Stuck here&quot; are creators whose next step this is: open the list to see who.</p>
            </div>
            <ol className="flex flex-col">
              {funnel.steps.map((row, index) => {
                const share = funnel.signups === 0 ? 0 : row.reached / funnel.signups;
                const active = step === row.step;
                return (
                  <li key={row.step} className={`flex flex-col gap-2 border-t border-line px-4 py-3 sm:px-5 ${active ? "bg-blue-soft" : ""}`}>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-semibold">
                        {index + 1}. {SETUP_STEP_LABELS[row.step]}
                      </span>
                      <span className="text-sm tabular-nums">
                        <strong>{row.reached.toLocaleString("en")}</strong> <span className="text-mute">({percentOf(row.reached, funnel.signups)})</span>
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-bg-subtle" aria-hidden="true">
                      <div className="h-full rounded-full bg-blue" style={{ width: `${Math.round(share * 100)}%` }} />
                    </div>
                    {row.stuck > 0 ? (
                      <Link href={funnelHref(period, row.step)} className="self-start text-sm font-semibold text-blue underline underline-offset-4" aria-current={active ? "true" : undefined}>
                        {row.stuck.toLocaleString("en")} stuck here: {SETUP_STEP_STUCK[row.step].toLowerCase()}
                      </Link>
                    ) : (
                      <span className="text-sm text-mute">Nobody stuck here</span>
                    )}
                  </li>
                );
              })}
            </ol>
          </ListCard>

          {step && (
            <ListCard>
              <div className="flex flex-col gap-1 p-4 sm:p-5">
                <h2 className="font-display text-h4">{step === "complete" ? "Finished every step" : `Stuck before: ${SETUP_STEP_LABELS[step]}`}</h2>
                <p className="text-sm text-mute">
                  {funnel.rowsTotal.toLocaleString("en")} {funnel.rowsTotal === 1 ? "creator" : "creators"}, longest waiting first{funnel.rowsTotal > funnel.rows.length ? ` (first ${funnel.rows.length})` : ""}.
                </p>
              </div>
              {funnel.rows.length === 0 ? (
                <p className="border-t border-line p-4 text-sm text-mute sm:p-5">Nobody here.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Creator</TableHead>
                      <TableHead>Signed up</TableHead>
                      <TableHead>Waiting</TableHead>
                      <TableHead>Steps done</TableHead>
                      <TableHead>Last active</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {funnel.rows.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell>
                          <Link href={`/admin/creators/${row.id}`} className="font-semibold hover:underline">
                            {row.name}
                          </Link>
                          <div className="text-xs text-mute">{row.ownerEmail || `@${row.slug}`}</div>
                        </TableCell>
                        <TableCell className="text-sm whitespace-nowrap">{formatDay(row.createdAt)}</TableCell>
                        <TableCell>
                          <Badge variant={row.stage.days >= 7 ? "danger" : row.stage.days >= 3 ? "soon" : "draft"}>{row.stage.days === 1 ? "1 day" : `${row.stage.days} days`}</Badge>
                        </TableCell>
                        <TableCell className="text-sm tabular-nums">{row.stage.doneCount} of 6</TableCell>
                        <TableCell className="text-sm whitespace-nowrap">{agoText(row.lastActive, now)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </ListCard>
          )}
          {!step && funnel.complete > 0 && (
            <Link href={funnelHref(period, "complete")} className="self-start text-sm font-semibold text-blue underline underline-offset-4">
              See the {funnel.complete.toLocaleString("en")} who finished every step
            </Link>
          )}
        </>
      )}
    </div>
  );
}
