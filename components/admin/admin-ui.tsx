import { FlaskConical } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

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

/**
 * A row of link "chips" for one filter (D-153): plain links, so filters work without JavaScript and
 * the URL can be shared. The chosen one is marked with aria-current.
 */
export function FilterLinks({ label, options, current, href }: { label: string; options: { value: string | undefined; label: string }[]; current: string | undefined; href: (value: string | undefined) => string }) {
  return (
    <nav aria-label={label} className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 text-xs font-semibold tracking-wide text-mute uppercase">{label}</span>
      {options.map((option) => {
        const active = option.value === current;
        return (
          <Link
            key={option.value ?? "all"}
            href={href(option.value)}
            aria-current={active ? "true" : undefined}
            className={cn(
              "inline-flex h-8 items-center rounded-full border px-3 text-sm font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-blue focus-visible:outline-none",
              active ? "border-blue bg-blue text-primary-foreground" : "border-line bg-surface text-ink hover:bg-bg-subtle",
            )}
          >
            {option.label}
          </Link>
        );
      })}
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
