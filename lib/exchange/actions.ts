"use server";

import { requireCreator } from "@/lib/auth/guards";
import { EXCHANGE_RATE_LIMIT } from "@/lib/config";
import { getExchangeRate } from "@/lib/exchange/rates";
import { convertAmount, convertPriceInput } from "@/lib/exchange/rules";
import { centsToInput, formatMoney, parseMoneyToCents, priceLimits, priceProblem, wrongSymbolProblem } from "@/lib/products/money";
import { rateLimitKey, takeRateLimit } from "@/lib/rate-limit";
import { err, ok, type Result } from "@/lib/result";

export type ConvertedPrice = {
  /** "$100.00" */
  original: string;
  /** "₹9,234.00" */
  converted: string;
  /** For the price field: "9234.00" */
  price: string;
  /** "1 USD = 92.34 INR" */
  rate: string;
  /** The day the rate was published (YYYY-MM-DD). */
  date: string;
};

/**
 * Suggests a price in the signed-in creator's store currency (D-146). It saves nothing: the creator
 * uses the suggestion in the editor and saves it there, where the price is checked like any other.
 */
export async function convertPriceAction(raw: unknown): Promise<Result<ConvertedPrice>> {
  const { user, store } = await requireCreator("/dashboard/products");
  const parsed = convertPriceInput.safeParse(raw);
  if (!parsed.success) return err("Check the amount and the currency.", "amount");
  const { amount, from } = parsed.data;
  const to = store.currency;
  if (from === to) return err(`Your store already sells in ${to.toUpperCase()}.`, "from");

  const cents = parseMoneyToCents(amount, from);
  if (cents === null) {
    return err(wrongSymbolProblem(amount, from) ? `That symbol is not for ${from.toUpperCase()}. Pick the right currency, or enter only the number.` : "Enter an amount above 0.", "amount");
  }
  if (cents === 0 || cents > priceLimits(from).max) return err(cents === 0 ? "Enter an amount above 0." : "This amount is too high.", "amount");

  if (!(await takeRateLimit(rateLimitKey("exchange:owner", user.id), EXCHANGE_RATE_LIMIT.max, EXCHANGE_RATE_LIMIT.windowMinutes))) {
    return err("Too many conversions. Wait a few minutes, or enter the price yourself.");
  }
  const rate = await getExchangeRate(from, to);
  const converted = rate && convertAmount(cents, rate);
  if (!rate || converted === null) return err("We couldn't get today's rate. Try again later, or enter the price yourself.");
  // Rounded down to nothing, or outside the limits for a price in this currency.
  const problem = converted === 0 ? "This amount is too small to convert." : priceProblem(converted, to, "Converted price");
  if (problem) return err(problem, "amount");

  return ok({
    original: formatMoney(cents, from),
    converted: formatMoney(converted, to),
    price: centsToInput(converted, to),
    rate: `1 ${from.toUpperCase()} = ${new Intl.NumberFormat("en", { maximumSignificantDigits: 8 }).format(rate.rate)} ${to.toUpperCase()}`,
    date: rate.date,
  });
}
