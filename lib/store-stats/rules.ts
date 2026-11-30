import { z } from "zod";

// Store views and Buy clicks (D-144): the pure rules for the route, the dashboard and tests. The browser
// only needs lib/store-stats/path.ts, so that visitors never download the validation library.

/** A valid message is well under this (two short slugs and an event name). */
export const STORE_STATS_MAX_BYTES = 400;

const store = z.string().regex(/^[a-z0-9-]{3,30}$/);
const product = z.string().regex(/^[a-z0-9-]{1,60}$/);

/** What the browser may send: which public page, never a store id, a count or anything about the visitor. */
export const storeStatInput = z.discriminatedUnion("event", [
  z.strictObject({ event: z.literal("store_view"), store }),
  z.strictObject({ event: z.literal("product_view"), store, product }),
  z.strictObject({ event: z.literal("buy_click"), store, product }),
]);
export type StoreStatInput = z.infer<typeof storeStatInput>;

/** Which total each event adds one to. */
export const STAT_FIELD = { store_view: "storeViews", product_view: "productViews", buy_click: "buyClicks" } as const;

export type StoreStats = { storeViews: number; productViews: number; buyClicks: number };

/** Days a creator can look back on the Analytics page. */
export const ACTIVITY_PERIODS = [30, 90] as const;
export type ActivityPeriod = (typeof ACTIVITY_PERIODS)[number];

/** The Analytics page with both cards' periods, so changing one keeps the other. */
export function analyticsHref({ sources, activity }: { sources: number; activity: number }): string {
  return `/dashboard/analytics?sources=${sources}&activity=${activity}`;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** The UTC day of a moment, like the sales charts use: YYYY-MM-DD. */
export function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** The last `days` UTC days, today included. */
export function lastUtcDays(days: number, now: Date): string[] {
  return Array.from({ length: days }, (_, index) => utcDay(new Date(now.getTime() - index * DAY_MS)));
}

// Not "cubot": that is a phone brand.
const BOT = /(?<!cu)bot\b|crawl|spider|slurp|headless|lighthouse|facebookexternalhit|meta-external|preview|pingdom|uptime|-user\/|python-|curl\/|wget|axios|node-fetch|okhttp|go-http|java\//i;

/** Known crawlers, link previews and tools, by what they call themselves. No user agent counts as one. */
export function isBot(userAgent: string | null): boolean {
  return !userAgent || BOT.test(userAgent);
}
