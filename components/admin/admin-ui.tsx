import { FlaskConical, X } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { FilterMenu } from "@/components/admin/filter-menu";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { formatMoney } from "@/lib/products/money";
import type { StoreAccess } from "@/lib/plans/access";

// Small building blocks for the admin pages (D-104).

export function AdminPageTitle({ title, description }: { title: string; description?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <h1 className="font-display text-h2">{title}</h1>
      {description && <p className="text-sm text-mute">{description}</p>}
    </div>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-line bg-surface p-4">
      <span className="text-xs font-semibold tracking-wide text-mute uppercase">{label}</span>
      <span className="font-display text-h2 tabular-nums">{value}</span>
      {hint && <span className="text-xs text-mute">{hint}</span>}
    </div>
  );
}

/** Money in several currencies ("$120.00 · ₹4,000"), or a dash. */
export function moneyList(rows: { currency: string; cents: number }[]): string {
  return rows.length === 0 ? "-" : rows.map((row) => formatMoney(row.cents, row.currency)).join(" · ");
}

export function PlanBadge({ access }: { access: StoreAccess }) {
  if (access.plan) return <Badge variant={access.state === "past_due" ? "danger" : "live"}>{access.plan === "pro" ? "Pro" : "Starter"}{access.state === "past_due" ? " (past due)" : ""}</Badge>;
  if (access.state === "suspended") return <Badge variant="danger">Suspended</Badge>;
  if (access.state === "founding") return <Badge variant="live">Founding</Badge>;
  if (access.state === "trial") return <Badge variant="testMode">Trial · {access.daysLeft !== null ? `${access.daysLeft}d` : "no end date"}</Badge>;
  return <Badge variant="danger">Paused</Badge>;
}

/** The text of a search box value from the URL, trimmed and cut. */
export function queryText(value: string | string[] | undefined, max = 100): string | undefined {
  const first = Array.isArray(value) ? value[0] : value;
  const text = first?.trim().slice(0, max);
  return text ? text : undefined;
}

type FilterOption = { value: string | undefined; label: string };
type FilterProps = { label: string; options: FilterOption[]; current: string | undefined; href: (value: string | undefined) => string };

/**
 * A single filter as a segmented switch (D-153): plain links, so filters work without JavaScript and
 * the URL can be shared. The chosen one is marked with aria-current. For pages with several
 * filters, use FilterBar with FilterSelect instead.
 */
export function FilterLinks({ label, options, current, href }: FilterProps) {
  return (
    <nav aria-label={label} className="flex max-w-full flex-wrap items-center gap-2">
      <span className="text-sm text-mute">{label}</span>
      <div className="inline-flex max-w-full overflow-x-auto rounded-lg border border-line bg-bg-subtle p-0.5">
        {options.map((option) => {
          const active = option.value === current;
          return (
            <Link
              key={option.value ?? "all"}
              href={href(option.value)}
              aria-current={active ? "true" : undefined}
              className={cn(
                "inline-flex h-8 shrink-0 items-center rounded-md px-3 text-sm whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-blue focus-visible:outline-none",
                active ? "bg-surface font-semibold text-ink ring-1 ring-line" : "font-medium text-mute hover:text-ink",
              )}
            >
              {option.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

/** One filter as a compact "Plan: All" dropdown, for use inside FilterBar. */
export function FilterSelect({ label, options, current, href }: FilterProps) {
  return <FilterMenu label={label} options={options.map((option) => ({ label: option.label, href: href(option.value), active: option.value === current }))} />;
}

/** A row of FilterSelect dropdowns, with "Clear filters" when any filter is set. */
export function FilterBar({ label = "Filters", clearHref, children }: { label?: string; clearHref?: string | null; children: ReactNode }) {
  return (
    <nav aria-label={label} className="flex flex-wrap items-center gap-2">
      {children}
      {clearHref && (
        <Link href={clearHref} className="inline-flex h-9 items-center gap-1 rounded-md px-2 text-sm font-semibold text-blue hover:underline focus-visible:ring-2 focus-visible:ring-blue focus-visible:outline-none">
          <X aria-hidden="true" className="size-4" />
          Clear filters
        </Link>
      )}
    </nav>
  );
}

/** Shown while no payment provider is live: totals then include test sales (D-141). */
export function TestModeNote() {
  return (
    <p role="note" className="flex items-start gap-2 rounded-md border border-line bg-yellow-soft px-4 py-3 text-sm text-ink">
      <FlaskConical aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
      <span>
        <strong>Test mode.</strong> Payments are not live yet, so these totals include test sales. Once PayPal or Stripe is live, test sales stop counting.
      </span>
    </p>
  );
}

/** "≈ $1,240 USD" for an approximate total across currencies; "≥" when a rate was missing. */
export function approxUsdText(usd: { cents: number; complete: boolean }): string {
  return `${usd.complete ? "≈" : "≥"} ${formatMoney(usd.cents, "usd")} USD`;
}

/** Net money per currency, with the approximate USD total under it when there are several currencies. */
export function MoneyValue({ rows, usd }: { rows: { currency: string; cents: number }[]; usd?: { cents: number; complete: boolean } }) {
  const several = rows.length > 1 || (rows.length === 1 && rows[0]?.currency !== "usd");
  return (
    <span className="flex flex-col">
      <span>{moneyList(rows)}</span>
      {usd && several && <span className="text-sm font-normal text-mute">{approxUsdText(usd)}</span>}
    </span>
  );
}
