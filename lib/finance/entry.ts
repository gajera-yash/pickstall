import { z } from "zod";

import { FINANCE_FOREIGN_CURRENCIES, FINANCE_MAX_AMOUNT_CENTS } from "@/lib/config";
import {
  categoriesFor,
  FINANCE_KINDS,
  isFinanceCategory,
  isFinanceParty,
  PAYMENT_METHODS,
  type FinanceCategory,
  type FinanceForeignCurrency,
  type FinanceKind,
  type FinanceParty,
  type PaymentMethod,
} from "@/lib/finance/options";
import { isRealDay } from "@/lib/finance/periods";
import { parseMoneyToCents } from "@/lib/products/money";
import { cleanText } from "@/lib/products/text";
import { err, fieldErrors, firstIssuePerField, ok, type Result } from "@/lib/result";

// One money entry of the admin tracker (D-154): what the form sends, how it is checked, and the
// clean values that are saved. Safe to import from client components.

/** The checked values of one entry, as they are saved. Amounts are integer paise. */
export type FinanceEntryValues = {
  kind: FinanceKind;
  /** The calendar day it happened (YYYY-MM-DD, India). */
  day: string;
  amountCents: number;
  /** The bill's own amount when it was in another currency (the INR amount is what was paid). */
  original: { cents: number; currency: FinanceForeignCurrency } | null;
  /** Null for transfers. */
  category: FinanceCategory | null;
  /** Expense: who paid. Income: who received it. Transfer: who gave. */
  party: FinanceParty;
  /** Transfers only: who received. */
  toParty: FinanceParty | null;
  /** Vendor (expense) or source (income); empty when not given. */
  counterparty: string;
  description: string;
  method: PaymentMethod;
  /** Invoice, receipt or UTR number. */
  reference: string;
};

/** One saved entry as the admin pages see it. */
export type FinanceEntry = FinanceEntryValues & { id: string; createdBy: string; updatedAt: Date; deletedAt: Date | null };

export const FINANCE_TEXT_LIMITS = { counterparty: 120, description: 500, reference: 80 } as const;

const line = (max: number) => z.string().max(max * 2).transform((value) => cleanText(value).replace(/\s+/g, " ").slice(0, max));

const formInput = z.object({
  kind: z.enum(FINANCE_KINDS, { error: "Pick expense, income or transfer." }),
  day: z.string().trim().max(10),
  amount: z.string().max(30),
  originalAmount: z.string().max(30).optional().default(""),
  originalCurrency: z.enum(FINANCE_FOREIGN_CURRENCIES).optional().default("usd"),
  category: z.string().max(40).optional().default(""),
  party: z.string().max(40),
  toParty: z.string().max(40).optional().default(""),
  counterparty: line(FINANCE_TEXT_LIMITS.counterparty).optional().default(""),
  description: z
    .string()
    .max(FINANCE_TEXT_LIMITS.description * 2)
    .transform((value) => cleanText(value, { multiline: true }).slice(0, FINANCE_TEXT_LIMITS.description))
    .optional()
    .default(""),
  method: z.enum(PAYMENT_METHODS, { error: "Pick how it was paid." }),
  reference: line(FINANCE_TEXT_LIMITS.reference).optional().default(""),
});

/** What the entry form sends (all text, as typed). */
export type FinanceEntryForm = z.input<typeof formInput>;

/**
 * Checks one entry from the form. `today` is India's date: entries may not be dated after it.
 * Every problem is returned at once, by field.
 */
export function parseFinanceEntry(raw: unknown, today: string): Result<FinanceEntryValues> {
  const parsed = formInput.safeParse(raw);
  if (!parsed.success) return fieldErrors(firstIssuePerField(parsed.error.issues));
  const input = parsed.data;
  const fields: Record<string, string> = {};

  if (!isRealDay(input.day)) fields.day = "Pick the date.";
  else if (input.day > today) fields.day = "The date can't be in the future.";
  else if (input.day < "2020-01-01") fields.day = "Check the year.";

  const amountCents = parseMoneyToCents(input.amount, "inr");
  if (amountCents === null || amountCents <= 0) fields.amount = "Enter the amount in rupees, like 1499 or 1499.50.";
  else if (amountCents > FINANCE_MAX_AMOUNT_CENTS) fields.amount = "That amount is too large for one entry.";

  let original: FinanceEntryValues["original"] = null;
  if (input.originalAmount.trim() !== "") {
    const cents = parseMoneyToCents(input.originalAmount, input.originalCurrency);
    if (cents === null || cents <= 0 || cents > FINANCE_MAX_AMOUNT_CENTS) fields.originalAmount = "Enter the bill's amount, like 20 or 19.99.";
    else original = { cents, currency: input.originalCurrency };
  }

  if (!isFinanceParty(input.party)) fields.party = "Pick who it was.";

  let category: FinanceCategory | null = null;
  let toParty: FinanceParty | null = null;
  if (input.kind === "transfer") {
    if (!isFinanceParty(input.toParty)) fields.toParty = "Pick who received it.";
    else if (input.toParty === input.party) fields.toParty = "Pick someone other than the sender.";
    else toParty = input.toParty;
  } else if (isFinanceCategory(input.category) && categoriesFor(input.kind).includes(input.category)) {
    category = input.category;
  } else {
    fields.category = "Pick a category.";
  }

  if (Object.keys(fields).length > 0 || amountCents === null || !isFinanceParty(input.party)) return fieldErrors(fields);

  return ok({
    kind: input.kind,
    day: input.day,
    amountCents,
    original,
    category,
    party: input.party,
    toParty,
    counterparty: input.kind === "transfer" ? "" : input.counterparty,
    description: input.description,
    method: input.method,
    reference: input.reference,
  });
}

/** An entry's id from a client request. */
export const financeEntryId = z.object({ id: z.uuid() });

/** The form values of a saved entry, for editing or duplicating it. */
export function entryToForm(entry: FinanceEntryValues): Required<FinanceEntryForm> {
  const centsToText = (cents: number) => (cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2));
  return {
    kind: entry.kind,
    day: entry.day,
    amount: centsToText(entry.amountCents),
    originalAmount: entry.original ? centsToText(entry.original.cents) : "",
    originalCurrency: entry.original?.currency ?? "usd",
    category: entry.category ?? "",
    party: entry.party,
    toParty: entry.toParty ?? "",
    counterparty: entry.counterparty,
    description: entry.description,
    method: entry.method,
    reference: entry.reference,
  };
}

/** A failed result for a missing entry. */
export const entryNotFound = () => err("That entry was not found. Refresh the page.");
