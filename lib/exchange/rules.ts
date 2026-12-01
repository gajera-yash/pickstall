import { z } from "zod";

import { CURRENCIES, EXCHANGE_RATE_MAX_AGE_DAYS, WHOLE_UNIT_CURRENCIES, type Currency } from "@/lib/config";
import { unitsPerWhole } from "@/lib/products/money";

// Turning a price in one currency into the store's currency (D-146). Pure, so it is unit-tested. The
// result is only a suggestion for the price field: the creator still has to use it and save.

/** A reference rate: 1 `from` is `rate` `to`, published on `date` (YYYY-MM-DD, UTC). */
export type ExchangeRate = { from: Currency; to: Currency; rate: number; date: string };

/** What the converter sends. The target is always the signed-in creator's store currency, never sent. */
export const convertPriceInput = z.object({
  amount: z.string().max(20),
  from: z.enum(CURRENCIES, { error: "Pick a currency." }),
});

const DAY_MS = 24 * 60 * 60 * 1000;

/** True when a rate's date is recent enough to price with (weekends and holidays have no new rates). */
export function rateIsCurrent(date: string, now: Date): boolean {
  const age = now.getTime() - Date.parse(date);
  // Up to a day ahead: the source may already be on tomorrow's date.
  return age >= -DAY_MS && age < (EXCHANGE_RATE_MAX_AGE_DAYS + 1) * DAY_MS;
}

/** A positive number as `digits / 10^scale`, exactly as written (also for "5.4e-7"). */
function exactDecimal(value: number): { digits: bigint; scale: number } {
  const [mantissa = "", exponent = "0"] = String(value).split("e");
  const [whole = "", fraction = ""] = mantissa.split(".");
  return { digits: BigInt(whole + fraction), scale: fraction.length - Number(exponent) };
}

/**
 * `amount` (in `from` units) in `to` units, rounded half up to an amount the currency can have (a
 * cent, a whole yen, a whole krona). Whole numbers all the way, so no float rounding. Null when the
 * rate or the result cannot be used.
 */
export function convertAmount(amount: number, { from, to, rate }: ExchangeRate): number | null {
  if (!Number.isSafeInteger(amount) || amount < 0 || !Number.isFinite(rate) || rate <= 0) return null;
  // ISK and UGX are kept as whole units times 100 (D-046).
  const step = WHOLE_UNIT_CURRENCIES.includes(to) ? BigInt(100) : BigInt(1);
  const { digits, scale } = exactDecimal(rate);
  const power = (exponent: number) => BigInt(10) ** BigInt(Math.max(0, exponent));
  const top = BigInt(amount) * digits * BigInt(unitsPerWhole(to)) * power(-scale);
  const bottom = BigInt(unitsPerWhole(from)) * step * power(scale);
  const result = Number(((top * BigInt(2) + bottom) / (bottom * BigInt(2))) * step);
  return Number.isSafeInteger(result) ? result : null;
}
