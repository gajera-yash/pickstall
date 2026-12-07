import type { FinanceEntry } from "@/lib/finance/entry";
import { FINANCE_CATEGORY_LABELS, FINANCE_KIND_LABELS, PAYMENT_METHOD_LABELS, partyLabel } from "@/lib/finance/options";
import { buildCsv } from "@/lib/orders/csv";
import { centsToInput } from "@/lib/products/money";

// The money tracker's CSV (D-154), for the accountant. `buildCsv` neutralizes spreadsheet formulas
// in every text cell (D-014); amounts are sent as numbers, so a negative one stays a number.
// Expenses are negative in "Signed (INR)", so the column adds up to the net.

export function financeCsv(entries: readonly FinanceEntry[]): string {
  return buildCsv(
    ["Date", "Type", "Category", "Paid by / received by / from", "To", "Vendor or source", "Description", "Method", "Reference", "Amount (INR)", "Signed (INR)", "Original amount", "Original currency", "Entry id"],
    entries.map((entry) => [
      entry.day,
      FINANCE_KIND_LABELS[entry.kind],
      entry.category ? FINANCE_CATEGORY_LABELS[entry.category] : "",
      partyLabel(entry.party),
      entry.toParty ? partyLabel(entry.toParty) : "",
      entry.counterparty,
      entry.description,
      PAYMENT_METHOD_LABELS[entry.method],
      entry.reference,
      entry.amountCents / 100,
      entry.kind === "transfer" ? 0 : (entry.kind === "expense" ? -entry.amountCents : entry.amountCents) / 100,
      entry.original ? centsToInput(entry.original.cents, entry.original.currency) : "",
      entry.original ? entry.original.currency.toUpperCase() : "",
      entry.id,
    ]),
  );
}
