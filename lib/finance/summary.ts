import { FINANCE_PARTNERS } from "@/lib/config";
import type { FinanceEntryValues } from "@/lib/finance/entry";
import { COMPANY_PARTY, EXPENSE_CATEGORIES, INCOME_CATEGORIES, type FinanceCategory, type FinanceParty, type PartnerId } from "@/lib/finance/options";
import { inPeriod, type FinancePeriod } from "@/lib/finance/periods";

// The money tracker's math (D-154). Pure functions on entries, all amounts integer paise.
//
// Partner balances: every party has a "position", what the business owes it.
//   - paying an expense from your own pocket raises your position;
//   - keeping income the business earned lowers it (you hold the business's money);
//   - a transfer raises the giver's position and lowers the receiver's.
// The partners together should carry the business in proportion to their shares, so a partner's
// balance is their position minus their share of all partners' positions. A positive balance means
// the other partners owe them. Shares are split to the exact paisa (fairShares), so the balances of
// all partners always add up to zero.

type Movement = Pick<FinanceEntryValues, "kind" | "amountCents" | "party" | "toParty">;

/** What the business owes each party, from every entry (all time). */
export function partyPositions(entries: readonly Movement[]): Record<FinanceParty, number> {
  const positions = Object.fromEntries([...FINANCE_PARTNERS.map((partner) => [partner.id, 0]), [COMPANY_PARTY, 0]]) as Record<FinanceParty, number>;
  for (const entry of entries) {
    if (entry.kind === "expense") positions[entry.party] += entry.amountCents;
    else if (entry.kind === "income") positions[entry.party] -= entry.amountCents;
    else if (entry.toParty) {
      positions[entry.party] += entry.amountCents;
      positions[entry.toParty] -= entry.amountCents;
    }
  }
  return positions;
}

export type PartnerBalance = {
  id: PartnerId;
  name: string;
  sharePercent: number;
  /** Expenses paid from their own pocket. */
  expensesPaidCents: number;
  /** Income they received and kept. */
  incomeReceivedCents: number;
  /** Transfers they gave minus transfers they received. */
  transfersNetCents: number;
  /** What the business owes them before sharing. */
  positionCents: number;
  /** Positive: the other partners owe them this much. Negative: they owe it. */
  balanceCents: number;
};

export type Balances = {
  partners: PartnerBalance[];
  /** Money in the company account (positive means it holds money). */
  companyCashCents: number;
  /** Who should pay whom to square up. Empty when everyone is square. */
  settlements: Settlement[];
};

export type Settlement = { from: PartnerId; to: PartnerId; cents: number };

/** Differences below one rupee are rounding, not money owed. */
const SQUARE_BELOW_CENTS = 100;

export function partnerBalances(entries: readonly Movement[]): Balances {
  const positions = partyPositions(entries);
  const partnersTotal = FINANCE_PARTNERS.reduce((sum, partner) => sum + positions[partner.id], 0);
  const fair = fairShares(partnersTotal, FINANCE_PARTNERS.map((partner) => partner.sharePercent));
  const partners = FINANCE_PARTNERS.map((partner, index): PartnerBalance => {
    let expensesPaidCents = 0;
    let incomeReceivedCents = 0;
    let transfersNetCents = 0;
    for (const entry of entries) {
      if (entry.kind === "expense" && entry.party === partner.id) expensesPaidCents += entry.amountCents;
      else if (entry.kind === "income" && entry.party === partner.id) incomeReceivedCents += entry.amountCents;
      else if (entry.kind === "transfer") {
        if (entry.party === partner.id) transfersNetCents += entry.amountCents;
        if (entry.toParty === partner.id) transfersNetCents -= entry.amountCents;
      }
    }
    const positionCents = positions[partner.id];
    return {
      id: partner.id,
      name: partner.name,
      sharePercent: partner.sharePercent,
      expensesPaidCents,
      incomeReceivedCents,
      transfersNetCents,
      positionCents,
      balanceCents: positionCents - (fair[index] ?? 0),
    };
  });
  return { partners, companyCashCents: -positions[COMPANY_PARTY], settlements: settleUp(partners) };
}

/**
 * Splits `totalCents` by percentages into whole paise that add up to exactly the total (largest
 * remainder: the paise left after rounding down go to the biggest fractions, the earlier partner
 * first on a tie). Rounding each share on its own could make the balances differ by a paisa.
 */
export function fairShares(totalCents: number, percents: readonly number[]): number[] {
  const exact = percents.map((percent) => (totalCents * percent) / 100);
  const shares = exact.map((value) => Math.floor(value));
  let left = totalCents - shares.reduce((sum, value) => sum + value, 0);
  const order = exact.map((value, index) => ({ index, fraction: value - Math.floor(value) })).sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (const { index } of order) {
    if (left <= 0) break;
    shares[index] = (shares[index] ?? 0) + 1;
    left -= 1;
  }
  return shares;
}

/** The fewest simple payments that square the partners up: the biggest debtor pays the biggest creditor first. */
export function settleUp(balances: readonly Pick<PartnerBalance, "id" | "balanceCents">[]): Settlement[] {
  const creditors = balances.filter((row) => row.balanceCents >= SQUARE_BELOW_CENTS).map((row) => ({ id: row.id, left: row.balanceCents }));
  const debtors = balances.filter((row) => row.balanceCents <= -SQUARE_BELOW_CENTS).map((row) => ({ id: row.id, left: -row.balanceCents }));
  creditors.sort((a, b) => b.left - a.left);
  debtors.sort((a, b) => b.left - a.left);
  const settlements: Settlement[] = [];
  let c = 0;
  let d = 0;
  while (c < creditors.length && d < debtors.length) {
    const creditor = creditors[c] as { id: PartnerId; left: number };
    const debtor = debtors[d] as { id: PartnerId; left: number };
    const cents = Math.min(creditor.left, debtor.left);
    if (cents >= SQUARE_BELOW_CENTS) settlements.push({ from: debtor.id, to: creditor.id, cents });
    creditor.left -= cents;
    debtor.left -= cents;
    if (creditor.left < SQUARE_BELOW_CENTS) c += 1;
    if (debtor.left < SQUARE_BELOW_CENTS) d += 1;
  }
  return settlements;
}

type Dated = Pick<FinanceEntryValues, "kind" | "amountCents" | "day" | "category" | "party">;

export type PeriodTotals = {
  expenseCents: number;
  incomeCents: number;
  /** Income minus expenses: positive is a profit. */
  netCents: number;
  entries: number;
  /** Expenses per category, largest first (categories with nothing left out). */
  expenseByCategory: { category: FinanceCategory; cents: number }[];
  incomeByCategory: { category: FinanceCategory; cents: number }[];
  /** Expenses per party who paid them in the period. */
  expenseByParty: { party: FinanceParty; cents: number }[];
};

export function periodTotals(entries: readonly Dated[], period: Pick<FinancePeriod, "from" | "to">): PeriodTotals {
  const byCategory = new Map<FinanceCategory, number>();
  const byParty = new Map<FinanceParty, number>();
  let expenseCents = 0;
  let incomeCents = 0;
  let count = 0;
  for (const entry of entries) {
    if (!inPeriod(entry.day, period)) continue;
    count += 1;
    if (entry.kind === "transfer") continue;
    if (entry.kind === "expense") {
      expenseCents += entry.amountCents;
      byParty.set(entry.party, (byParty.get(entry.party) ?? 0) + entry.amountCents);
    } else incomeCents += entry.amountCents;
    if (entry.category) byCategory.set(entry.category, (byCategory.get(entry.category) ?? 0) + entry.amountCents);
  }
  const ranked = (categories: readonly FinanceCategory[]) =>
    categories
      .map((category) => ({ category, cents: byCategory.get(category) ?? 0 }))
      .filter((row) => row.cents > 0)
      .sort((a, b) => b.cents - a.cents);
  return {
    expenseCents,
    incomeCents,
    netCents: incomeCents - expenseCents,
    entries: count,
    expenseByCategory: ranked(EXPENSE_CATEGORIES),
    incomeByCategory: ranked(INCOME_CATEGORIES),
    expenseByParty: [...byParty.entries()].map(([party, cents]) => ({ party, cents })).sort((a, b) => b.cents - a.cents),
  };
}

export type MonthRow = { month: string; expenseCents: number; incomeCents: number; netCents: number };

/** Expenses, income and net for each of the given months ("2026-12"). */
export function monthlyTotals(entries: readonly Pick<FinanceEntryValues, "kind" | "amountCents" | "day">[], months: readonly string[]): MonthRow[] {
  const rows = new Map(months.map((month) => [month, { month, expenseCents: 0, incomeCents: 0, netCents: 0 }]));
  for (const entry of entries) {
    const row = rows.get(entry.day.slice(0, 7));
    if (!row || entry.kind === "transfer") continue;
    if (entry.kind === "expense") row.expenseCents += entry.amountCents;
    else row.incomeCents += entry.amountCents;
    row.netCents = row.incomeCents - row.expenseCents;
  }
  return [...rows.values()];
}

export type EntryFilters = { kind?: string; party?: string; category?: string; q?: string };

/** The entries matching the table filters: kind, party (either side of a transfer), category and a search. */
export function filterEntries<T extends Pick<FinanceEntryValues, "kind" | "party" | "toParty" | "category" | "counterparty" | "description" | "reference">>(entries: readonly T[], filters: EntryFilters): T[] {
  const q = filters.q?.trim().toLowerCase();
  return entries.filter(
    (entry) =>
      (!filters.kind || entry.kind === filters.kind) &&
      (!filters.party || entry.party === filters.party || entry.toParty === filters.party) &&
      (!filters.category || entry.category === filters.category) &&
      (!q || `${entry.counterparty} ${entry.description} ${entry.reference}`.toLowerCase().includes(q)),
  );
}
