import { z } from "zod";

import type { StoreAccess } from "@/lib/plans/access";
import { setupStepOf, type SetupStep } from "@/lib/admin/setup-funnel-rules";

// Pure rules for the admin's money and filters (D-153). No database here, so they are easy to test.

export const ADMIN_PERIODS = [7, 30, 90] as const;
export type AdminPeriod = (typeof ADMIN_PERIODS)[number];

/** The overview period from the URL: 7, 30 or 90 days, 30 by default. */
export function parsePeriod(value: string | string[] | undefined): AdminPeriod {
  const first = Array.isArray(value) ? value[0] : value;
  const number = Number(first);
  return (ADMIN_PERIODS as readonly number[]).includes(number) ? (number as AdminPeriod) : 30;
}

/** Sales in one currency: what buyers paid, what went back, and what is left. */
export type CurrencySales = { currency: string; grossCents: number; refundedCents: number; netCents: number; orders: number };

/** Per-currency rows as plain money (net, or refunds), biggest first, without zero rows. */
export function moneyOf(rows: CurrencySales[], part: "netCents" | "refundedCents" | "grossCents"): { currency: string; cents: number }[] {
  return rows
    .filter((row) => row[part] > 0)
    .map((row) => ({ currency: row.currency, cents: row[part] }))
    .sort((a, b) => b.cents - a.cents);
}

/** Change against the previous period in whole percent; null when there was nothing before. */
export function changePercent(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

/** "+12%", "-5%", "0%", or "new" when the previous period had nothing. */
export function changeLabel(current: number, previous: number): string {
  const change = changePercent(current, previous);
  if (change === null) return current > 0 ? "new" : "0%";
  return `${change > 0 ? "+" : ""}${change}%`;
}

/** The price buyers pay now: the sale price when there is one below the regular price. */
export function effectivePriceCents(product: { priceCents: number; salePriceCents?: number | null }): number {
  const sale = product.salePriceCents;
  return typeof sale === "number" && sale >= 0 && sale < product.priceCents ? sale : product.priceCents;
}

/** Average order value in cents, or null without orders. */
export function averageCents(totalCents: number, orders: number): number | null {
  return orders > 0 ? Math.round(totalCents / orders) : null;
}

// ---- Creators list filters ----

export const CREATOR_STATES = ["trial", "paid", "past_due", "founding", "paused", "suspended"] as const;
export type CreatorState = (typeof CREATOR_STATES)[number];
export const CREATOR_STATE_LABELS: Record<CreatorState, string> = { trial: "On trial", paid: "Paid plan", past_due: "Past due", founding: "Founding", paused: "Paused", suspended: "Suspended" };
export const CREATOR_SORTS = ["newest", "sales"] as const;
export type CreatorSort = (typeof CREATOR_SORTS)[number];

/** Whether a store's plan access is in the chosen state. */
export function accessMatches(access: StoreAccess, state: CreatorState): boolean {
  switch (state) {
    case "paid":
      return access.plan !== null && (access.state === "active" || access.state === "past_due");
    case "past_due":
      return access.state === "past_due";
    default:
      return access.state === state;
  }
}

const pick = <T extends string>(list: readonly T[], value: unknown): T | undefined => (typeof value === "string" && (list as readonly string[]).includes(value) ? (value as T) : undefined);
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** `step`: stores whose next setup step is this one, or "complete" (D-162). */
export type CreatorFilters = { q?: string; state?: CreatorState; live?: "live" | "draft"; step?: SetupStep | "complete"; sort: CreatorSort; page: number };

export function parseCreatorFilters(raw: Record<string, string | string[] | undefined>): CreatorFilters {
  const q = first(raw.q)?.trim().slice(0, 100);
  const page = Math.floor(Number(first(raw.page)));
  return {
    q: q || undefined,
    state: pick(CREATOR_STATES, first(raw.state)),
    live: pick(["live", "draft"] as const, first(raw.live)),
    step: setupStepOf(first(raw.step)) ?? undefined,
    sort: pick(CREATOR_SORTS, first(raw.sort)) ?? "newest",
    page: Number.isFinite(page) && page >= 1 && page <= 1000 ? page : 1,
  };
}

// ---- Orders list filters ----

export const ADMIN_ORDER_STATUSES = ["paid", "pending", "refunded", "failed"] as const;
export const ADMIN_ORDER_PROVIDERS = ["paypal", "stripe", "free", "mock"] as const;
export const ADMIN_ORDER_MODES = ["live", "test"] as const;

export type OrderFilters = {
  q?: string;
  status?: (typeof ADMIN_ORDER_STATUSES)[number];
  provider?: (typeof ADMIN_ORDER_PROVIDERS)[number];
  mode?: (typeof ADMIN_ORDER_MODES)[number];
  /** Inclusive UTC days, as YYYY-MM-DD. */
  from?: string;
  to?: string;
  before?: Date;
};

const day = z.iso.date();

export function parseOrderFilters(raw: Record<string, string | string[] | undefined>): OrderFilters {
  const q = first(raw.q)?.trim().slice(0, 200);
  const from = day.safeParse(first(raw.from)).data;
  const to = day.safeParse(first(raw.to)).data;
  const beforeText = first(raw.before)?.slice(0, 40);
  const before = beforeText ? new Date(beforeText) : undefined;
  return {
    q: q || undefined,
    status: pick(ADMIN_ORDER_STATUSES, first(raw.status)),
    provider: pick(ADMIN_ORDER_PROVIDERS, first(raw.provider)),
    mode: pick(ADMIN_ORDER_MODES, first(raw.mode)),
    // A range given the wrong way round is read the right way round.
    ...(from && to && from > to ? { from: to, to: from } : { from, to }),
    before: before && !Number.isNaN(before.getTime()) ? before : undefined,
  };
}

/** The UTC time range of the day filters: from the start of `from` to the end of `to`. */
export function dayRange(filters: Pick<OrderFilters, "from" | "to">): { $gte?: Date; $lt?: Date } | null {
  if (!filters.from && !filters.to) return null;
  const range: { $gte?: Date; $lt?: Date } = {};
  if (filters.from) range.$gte = new Date(`${filters.from}T00:00:00.000Z`);
  if (filters.to) range.$lt = new Date(new Date(`${filters.to}T00:00:00.000Z`).getTime() + 24 * 60 * 60 * 1000);
  return range;
}

// ---- Products list filters ----

export const ADMIN_PRODUCT_STATUSES = ["published", "draft", "archived"] as const;
export const ADMIN_PRODUCT_TYPES = ["digital", "course", "coaching", "lead_magnet"] as const;
export const PRODUCT_TYPE_LABELS: Record<(typeof ADMIN_PRODUCT_TYPES)[number], string> = { digital: "Digital", course: "Course", coaching: "Coaching", lead_magnet: "Collect emails" };

export type ProductFilters = { q?: string; status?: (typeof ADMIN_PRODUCT_STATUSES)[number]; type?: (typeof ADMIN_PRODUCT_TYPES)[number] };

export function parseProductFilters(raw: Record<string, string | string[] | undefined>): ProductFilters {
  const q = first(raw.q)?.trim().slice(0, 100);
  return { q: q || undefined, status: pick(ADMIN_PRODUCT_STATUSES, first(raw.status)), type: pick(ADMIN_PRODUCT_TYPES, first(raw.type)) };
}
