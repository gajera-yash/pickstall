import "server-only";

import { z } from "zod";

import { EXCHANGE_RATE_CACHE_MINUTES, type Currency } from "@/lib/config";
import { rateIsCurrent, type ExchangeRate } from "@/lib/exchange/rules";
import { logger } from "@/lib/logger";

// Exchange rates from Frankfurter (frankfurter.dev, D-146): free, no key, commercial use allowed.
// Reference rates from central banks, updated through the day, not live market quotes. GET
// /v2/rate/{from}/{to} answers {"date":"2026-12-01","base":"USD","quote":"INR","rate":92.34} (checked
// 2026-12-01). Only the two currency codes are sent: no price and nothing about the creator.

const ENDPOINT = "https://api.frankfurter.dev/v2/rate";
const TIMEOUT_MS = 5000;

const rateResponse = z.object({ date: z.iso.date(), base: z.string(), quote: z.string(), rate: z.number().positive() });

// Per server instance. At most one entry per currency pair.
const cache = new Map<string, { rate: ExchangeRate; until: number }>();

/** Today's rate for these two currencies, or null when there is none we can trust. Never throws. */
export async function getExchangeRate(from: Currency, to: Currency, now = new Date()): Promise<ExchangeRate | null> {
  const key = `${from}/${to}`;
  const kept = cache.get(key);
  if (kept && kept.until > now.getTime() && rateIsCurrent(kept.rate.date, now)) return kept.rate;
  try {
    const response = await fetch(`${ENDPOINT}/${key}`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS), redirect: "error", cache: "no-store" });
    if (!response.ok) {
      logger.warn("exchange.rate_refused", { status: response.status, pair: key });
      return null;
    }
    const parsed = rateResponse.safeParse(await response.json());
    if (!parsed.success || parsed.data.base.toLowerCase() !== from || parsed.data.quote.toLowerCase() !== to || !rateIsCurrent(parsed.data.date, now)) {
      logger.warn("exchange.rate_unusable", { pair: key });
      return null;
    }
    const rate: ExchangeRate = { from, to, rate: parsed.data.rate, date: parsed.data.date };
    cache.set(key, { rate, until: now.getTime() + EXCHANGE_RATE_CACHE_MINUTES * 60_000 });
    return rate;
  } catch (error) {
    logger.warn("exchange.rate_failed", { name: error instanceof Error ? error.name : undefined, pair: key });
    return null;
  }
}
