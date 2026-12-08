import { ArrowRight, Download, Trash2, Wallet } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

import { AdminBarChart } from "@/components/admin/admin-chart";
import { AdminPageTitle, FilterLinks, queryText, Stat } from "@/components/admin/admin-ui";
import { AddFinanceEntryButton, FinanceEntryMenu, RecordSettlementButton, RestoreFinanceEntryButton } from "@/components/admin/finance/entry-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAdmin } from "@/lib/admin/guard";
import { entryToForm, type FinanceEntry } from "@/lib/finance/entry";
import {
  EXPENSE_CATEGORIES,
  FINANCE_CATEGORY_LABELS,
  FINANCE_KIND_LABELS,
  FINANCE_KINDS,
  FINANCE_PARTIES,
  formatInr,
  INCOME_CATEGORIES,
  isFinanceCategory,
  isFinanceParty,
  PAYMENT_METHOD_LABELS,
  partyLabel,
} from "@/lib/finance/options";
import { chartMonths, fyLabel, fyStartYear, indiaToday, inPeriod, monthLabel, resolvePeriod, type FinancePeriod } from "@/lib/finance/periods";
import { deletedFinanceEntries, liveFinanceEntries } from "@/lib/finance/queries";
import { filterEntries, monthlyTotals, partnerBalances, periodTotals, type EntryFilters } from "@/lib/finance/summary";
import { cn } from "@/lib/utils";

// The business books (D-154): expenses, income and transfers of the partners, with totals for a
// period, what each partner has put in, who owes whom, and a CSV for the accountant. Platform
// admins only.

const TABLE_ROWS_MAX = 300;

type Search = Record<string, string | string[] | undefined>;

function readFilters(search: Search): EntryFilters {
  const kind = queryText(search.kind, 20);
  const party = queryText(search.party, 40);
  const category = queryText(search.category, 40);
  return {
    kind: kind && (FINANCE_KINDS as readonly string[]).includes(kind) ? kind : undefined,
    party: party && isFinanceParty(party) ? party : undefined,
    category: category && isFinanceCategory(category) ? category : undefined,
    q: queryText(search.q, 80),
  };
}

/** The finance page link with the given query values (undefined drops one). */
function financeHref(values: Record<string, string | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value) params.set(key, value);
  const query = params.toString();
  return query ? `/admin/finance?${query}` : "/admin/finance";
}

export default function AdminFinancePage({ searchParams }: PageProps<"/admin/finance">) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-lg" />}>
      <FinanceContent searchParams={searchParams} />
    </Suspense>
  );
}

async function FinanceContent({ searchParams }: { searchParams: Promise<Search> }) {
  await requireAdmin("finance");
  const search = await searchParams;
  const today = indiaToday();
  const period = resolvePeriod(queryText(search.period, 20), today);
  const filters = readFilters(search);
  const showDeleted = search.show === "deleted";

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <AdminPageTitle title="Finance" description="Business expenses and income, what each partner has put in, and who owes whom. Amounts in rupees." />
        <AddFinanceEntryButton today={today} />
      </div>
      <PeriodPicker period={period} today={today} filters={filters} />
      {showDeleted ? <DeletedEntries period={period} /> : <Books period={period} filters={filters} today={today} />}
    </>
  );
}

function PeriodPicker({ period, today, filters }: { period: FinancePeriod; today: string; filters: EntryFilters }) {
  const fy = fyStartYear(today);
  const options = [
    { value: "month", label: "This month" },
    { value: "last-month", label: "Last month" },
    { value: "fy", label: `This year (${fyLabel(fy)})` },
    { value: "last-fy", label: fyLabel(fy - 1) },
    { value: "all", label: "All time" },
  ];
  const known = options.some((option) => option.value === period.key);
  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <FilterLinks label="Period" options={known ? options : [...options, { value: period.key, label: period.label }]} current={period.key} href={(value) => financeHref({ ...filters, period: value })} />
      <form action="/admin/finance" className="flex items-end gap-2">
        {Object.entries(filters).map(([key, value]) => (value ? <input key={key} type="hidden" name={key} value={value} /> : null))}
        <label className="flex flex-col gap-1 text-xs font-semibold tracking-wide text-mute uppercase">
          Pick a month
          <Input type="month" name="period" min="2020-01" max={today.slice(0, 7)} defaultValue={/^\d{4}-\d{2}$/.test(period.key) ? period.key : today.slice(0, 7)} className="h-9 w-44 text-sm" />
        </label>
        <Button type="submit" variant="secondary" size="sm">
          Show
        </Button>
      </form>
    </div>
  );
}

async function Books({ period, filters, today }: { period: FinancePeriod; filters: EntryFilters; today: string }) {
  const entries = await liveFinanceEntries();
  const totals = periodTotals(entries, period);
  const balances = partnerBalances(entries);
  const months = monthlyTotals(entries, chartMonths(period, today));
  const inThisPeriod = entries.filter((entry) => inPeriod(entry.day, period));
  const rows = filterEntries(inThisPeriod, filters);
  const filtered = Boolean(filters.kind || filters.party || filters.category || filters.q);
  const exportHref = `/admin/finance/export?${new URLSearchParams(Object.entries({ period: period.key, ...filters }).filter((pair): pair is [string, string] => Boolean(pair[1]))).toString()}`;

  if (entries.length === 0) {
    return (
      <Card>
        <EmptyState icon={Wallet} title="No entries yet" action={<AddFinanceEntryButton today={today} />}>
          Add every business expense and income here: hosting, domains, ads, tools, plan revenue. Note who paid, and the page works out what each partner has put in and who owes whom.
        </EmptyState>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <section aria-label={`Totals for ${period.label}`} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Expenses" value={formatInr(totals.expenseCents)} hint={period.label} />
        <Stat label="Income" value={formatInr(totals.incomeCents)} hint={period.label} />
        <Stat label={totals.netCents >= 0 ? "Profit" : "Loss"} value={<span className={totals.netCents >= 0 ? "text-mint" : "text-danger"}>{formatInr(Math.abs(totals.netCents))}</span>} hint="Income minus expenses" />
        <Stat label="Entries" value={totals.entries.toLocaleString("en-IN")} hint={totals.expenseByParty.length ? totals.expenseByParty.map((row) => `${partyLabel(row.party)} paid ${formatInr(row.cents)}`).join(" · ") : "No expenses in this period"} />
      </section>

      <PartnerBalances balances={balances} today={today} />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <CategoryBreakdown title="Expenses by category" rows={totals.expenseByCategory} total={totals.expenseCents} period={period} />
        <Card className="gap-3">
          <h2 className="font-display text-h4">Expenses by month</h2>
          <AdminBarChart title="Expenses by month" labels={months.map((row) => monthLabel(row.month))} values={months.map((row) => row.expenseCents)} format={formatInr} />
          <MonthTable rows={months} />
        </Card>
      </div>

      {totals.incomeByCategory.length > 0 && <CategoryBreakdown title="Income by category" rows={totals.incomeByCategory} total={totals.incomeCents} period={period} />}

      <Card className="gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-h4">Entries · {period.label}</h2>
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <Link href={financeHref({ period: period.key, show: "deleted" })} className="inline-flex items-center gap-1.5 font-semibold text-mute hover:text-ink">
              <Trash2 aria-hidden="true" className="size-4" />
              Deleted entries
            </Link>
            <a href={exportHref} className="inline-flex items-center gap-1.5 font-semibold text-blue underline underline-offset-4">
              <Download aria-hidden="true" className="size-4" />
              Download CSV
            </a>
          </div>
        </div>
        <EntryFiltersForm period={period} filters={filters} />
        {rows.length === 0 ? (
          <EmptyState icon={Wallet} title={filtered ? "No entries match" : "No entries in this period"}>
            {filtered ? "Try other filters, or clear them." : "Pick another period above, or add an entry."}
          </EmptyState>
        ) : (
          <>
            <EntryTable entries={rows.slice(0, TABLE_ROWS_MAX)} today={today} />
            {rows.length > TABLE_ROWS_MAX && (
              <p className="text-sm text-mute">
                Showing the newest {TABLE_ROWS_MAX} of {rows.length.toLocaleString("en-IN")} entries. Pick a shorter period or download the CSV for all of them.
              </p>
            )}
          </>
        )}
      </Card>
    </div>
  );
}

function PartnerBalances({ balances, today }: { balances: ReturnType<typeof partnerBalances>; today: string }) {
  return (
    <Card className="gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-h4">Partners (all time)</h2>
        <p className="text-sm text-mute">What each partner has put in, from every entry so far, shared {balances.partners.map((partner) => `${partner.sharePercent}%`).join(" / ")}.</p>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {balances.partners.map((partner) => (
          <div key={partner.id} className="flex flex-col gap-3 rounded-lg border border-line p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">{partner.name}</span>
              <Badge variant="draft">{partner.sharePercent}% share</Badge>
            </div>
            <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-mute">Expenses paid</dt>
              <dd className="text-right tabular-nums">{formatInr(partner.expensesPaidCents)}</dd>
              <dt className="text-mute">Income kept</dt>
              <dd className="text-right tabular-nums">{partner.incomeReceivedCents ? `- ${formatInr(partner.incomeReceivedCents)}` : formatInr(0)}</dd>
              <dt className="text-mute">Transfers given minus received</dt>
              <dd className="text-right tabular-nums">{formatInr(partner.transfersNetCents)}</dd>
              <dt className="font-semibold">Put in overall</dt>
              <dd className="text-right font-semibold tabular-nums">{formatInr(partner.positionCents)}</dd>
            </dl>
            <p className={cn("text-sm font-semibold", partner.balanceCents >= 100 ? "text-mint" : partner.balanceCents <= -100 ? "text-danger" : "text-mute")}>
              {partner.balanceCents >= 100 ? `Gets back ${formatInr(partner.balanceCents)}` : partner.balanceCents <= -100 ? `Owes ${formatInr(-partner.balanceCents)}` : "Square"}
            </p>
          </div>
        ))}
      </div>
      {balances.settlements.length === 0 ? (
        <p role="status" className="rounded-md bg-mint-soft px-4 py-3 text-sm font-semibold text-mint">
          {balances.partners.map((partner) => partner.name).join(" and ")} are square.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {balances.settlements.map((settlement) => (
            <li key={`${settlement.from}-${settlement.to}`} className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-yellow-soft px-4 py-3 text-sm">
              <span className="flex flex-wrap items-center gap-1.5">
                <strong>{partyLabel(settlement.from)}</strong>
                <ArrowRight aria-label="pays" className="size-4" />
                <strong>{partyLabel(settlement.to)}</strong>
                <span className="font-semibold tabular-nums">{formatInr(settlement.cents)}</span>
                <span className="text-mute">to square up</span>
              </span>
              <RecordSettlementButton from={settlement.from} to={settlement.to} cents={settlement.cents} today={today} />
            </li>
          ))}
        </ul>
      )}
      {balances.companyCashCents !== 0 && (
        <p className="text-sm text-mute">
          Company account holds <span className="font-semibold text-ink tabular-nums">{formatInr(balances.companyCashCents)}</span> by these entries.
        </p>
      )}
    </Card>
  );
}

function CategoryBreakdown({ title, rows, total, period }: { title: string; rows: { category: keyof typeof FINANCE_CATEGORY_LABELS; cents: number }[]; total: number; period: FinancePeriod }) {
  return (
    <Card className="gap-3">
      <h2 className="font-display text-h4">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-mute">Nothing in {period.label}.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((row) => {
            const percent = total > 0 ? Math.round((row.cents / total) * 100) : 0;
            return (
              <li key={row.category} className="flex flex-col gap-1.5">
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <Link href={financeHref({ period: period.key, category: row.category })} className="font-semibold hover:underline">
                    {FINANCE_CATEGORY_LABELS[row.category]}
                  </Link>
                  <span className="tabular-nums">
                    {formatInr(row.cents)} <span className="text-mute">· {percent}%</span>
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-bg-subtle" aria-hidden="true">
                  <div className="h-full rounded-full bg-blue" style={{ width: `${Math.max(percent, 1)}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function MonthTable({ rows }: { rows: ReturnType<typeof monthlyTotals> }) {
  const shown = rows.filter((row) => row.expenseCents || row.incomeCents);
  if (shown.length === 0) return <p className="text-sm text-mute">No expenses or income in these months.</p>;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Month</TableHead>
          <TableHead numeric>Expenses</TableHead>
          <TableHead numeric>Income</TableHead>
          <TableHead numeric>Net</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {shown.map((row) => (
          <TableRow key={row.month}>
            <TableCell>
              <Link href={financeHref({ period: row.month })} className="font-semibold whitespace-nowrap hover:underline">
                {monthLabel(row.month)}
              </Link>
            </TableCell>
            <TableCell numeric>{formatInr(row.expenseCents)}</TableCell>
            <TableCell numeric>{formatInr(row.incomeCents)}</TableCell>
            <TableCell numeric className={cn("whitespace-nowrap", row.netCents >= 0 ? "text-mint" : "text-danger")}>
              {row.netCents < 0 ? "-" : ""}
              {formatInr(Math.abs(row.netCents))}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function EntryFiltersForm({ period, filters }: { period: FinancePeriod; filters: EntryFilters }) {
  return (
    <form action="/admin/finance" className="flex flex-wrap items-center gap-2 [&>div]:w-full sm:[&>div]:w-44">
      <input type="hidden" name="period" value={period.key} />
      <Input name="q" type="search" defaultValue={filters.q ?? ""} placeholder="Search vendor, note, invoice..." aria-label="Search entries" className="h-10 w-full text-sm sm:w-auto sm:min-w-60 sm:flex-1" maxLength={80} />
      <NativeSelect name="kind" defaultValue={filters.kind ?? ""} aria-label="Type" size="sm">
        <NativeSelectOption value="">All types</NativeSelectOption>
        {FINANCE_KINDS.map((kind) => (
          <NativeSelectOption key={kind} value={kind}>
            {FINANCE_KIND_LABELS[kind]}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <NativeSelect name="party" defaultValue={filters.party ?? ""} aria-label="Partner" size="sm">
        <NativeSelectOption value="">Everyone</NativeSelectOption>
        {FINANCE_PARTIES.map((party) => (
          <NativeSelectOption key={party} value={party}>
            {partyLabel(party)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <NativeSelect name="category" defaultValue={filters.category ?? ""} aria-label="Category" size="sm">
        <NativeSelectOption value="">All categories</NativeSelectOption>
        <optgroup label="Expenses">
          {EXPENSE_CATEGORIES.map((category) => (
            <NativeSelectOption key={category} value={category}>
              {FINANCE_CATEGORY_LABELS[category]}
            </NativeSelectOption>
          ))}
        </optgroup>
        <optgroup label="Income">
          {INCOME_CATEGORIES.map((category) => (
            <NativeSelectOption key={category} value={category}>
              {FINANCE_CATEGORY_LABELS[category]}
            </NativeSelectOption>
          ))}
        </optgroup>
      </NativeSelect>
      <span className="flex items-center gap-2">
        <Button type="submit" variant="secondary" size="sm" className="h-10">
          Filter
        </Button>
        {(filters.kind || filters.party || filters.category || filters.q) && (
          <Link href={financeHref({ period: period.key })} className="text-sm font-semibold text-mute hover:text-ink">
            Clear
          </Link>
        )}
      </span>
    </form>
  );
}

function entrySummary(entry: FinanceEntry): string {
  const what = entry.kind === "transfer" ? `Transfer ${partyLabel(entry.party)} to ${entry.toParty ? partyLabel(entry.toParty) : "?"}` : `${FINANCE_KIND_LABELS[entry.kind]} ${entry.counterparty || (entry.category ? FINANCE_CATEGORY_LABELS[entry.category] : "")}`;
  return `${what.trim()}, ${formatInr(entry.amountCents)} on ${formatEntryDay(entry.day)}`;
}

function formatEntryDay(day: string): string {
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
}

function AmountCell({ entry }: { entry: FinanceEntry }) {
  if (entry.kind === "transfer") return <span className="text-mute">{formatInr(entry.amountCents)}</span>;
  const income = entry.kind === "income";
  return (
    <span className="flex flex-col items-end">
      <span className={cn("font-semibold", income && "text-mint")}>
        {income ? "+" : "-"}
        {formatInr(entry.amountCents)}
      </span>
      {entry.original && (
        <span className="text-xs text-mute">
          {entry.original.currency.toUpperCase()} {(entry.original.cents / 100).toFixed(2)}
        </span>
      )}
    </span>
  );
}

function entryWho(entry: FinanceEntry): string {
  return entry.kind === "transfer" && entry.toParty ? `${partyLabel(entry.party)} → ${partyLabel(entry.toParty)}` : partyLabel(entry.party);
}

function EntryDetails({ entry }: { entry: FinanceEntry }) {
  return (
    <span className="flex min-w-24 flex-col gap-0.5 sm:min-w-48">
      <span className="text-xs text-mute sm:hidden">{formatEntryDay(entry.day)}</span>
      <span className="font-semibold">
        {entry.kind === "transfer" ? "Transfer" : entry.counterparty || (entry.category ? FINANCE_CATEGORY_LABELS[entry.category] : FINANCE_KIND_LABELS[entry.kind])}
      </span>
      <span className="text-xs text-mute">
        {[entry.kind !== "transfer" && entry.counterparty && entry.category ? FINANCE_CATEGORY_LABELS[entry.category] : null, entry.description || null, entry.reference ? `Ref ${entry.reference}` : null].filter(Boolean).join(" · ")}
      </span>
      <span className="text-xs text-mute md:hidden">{entryWho(entry)}</span>
    </span>
  );
}

function EntryTable({ entries, today }: { entries: FinanceEntry[]; today: string }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="hidden sm:table-cell">Date</TableHead>
          <TableHead>Details</TableHead>
          <TableHead className="hidden md:table-cell">Who</TableHead>
          <TableHead className="hidden xl:table-cell">Paid with</TableHead>
          <TableHead numeric>Amount</TableHead>
          <TableHead>
            <span className="sr-only">Actions</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {entries.map((entry) => (
          <TableRow key={entry.id}>
            <TableCell className="hidden whitespace-nowrap text-mute sm:table-cell">{formatEntryDay(entry.day)}</TableCell>
            <TableCell>
              <EntryDetails entry={entry} />
            </TableCell>
            <TableCell className="hidden whitespace-nowrap md:table-cell">{entryWho(entry)}</TableCell>
            <TableCell className="hidden whitespace-nowrap text-mute xl:table-cell">{PAYMENT_METHOD_LABELS[entry.method]}</TableCell>
            <TableCell numeric className="whitespace-nowrap">
              <AmountCell entry={entry} />
            </TableCell>
            <TableCell className="w-12 pl-0 text-right">
              <FinanceEntryMenu id={entry.id} form={entryToForm(entry)} summary={entrySummary(entry)} today={today} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

async function DeletedEntries({ period }: { period: FinancePeriod }) {
  const entries = await deletedFinanceEntries();
  return (
    <Card className="gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-h4">Deleted entries</h2>
        <Link href={financeHref({ period: period.key })} className="text-sm font-semibold text-blue underline underline-offset-4">
          Back to the books
        </Link>
      </div>
      <p className="text-sm text-mute">Deleted entries don&apos;t count in any total. Restore one to put it back.</p>
      {entries.length === 0 ? (
        <EmptyState icon={Trash2} title="Nothing deleted">
          Entries you delete show up here, so a mistake can be undone.
        </EmptyState>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="hidden sm:table-cell">Date</TableHead>
              <TableHead>Details</TableHead>
              <TableHead className="hidden md:table-cell">Who</TableHead>
              <TableHead numeric>Amount</TableHead>
              <TableHead>
                <span className="sr-only">Restore</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {entries.map((entry) => (
              <TableRow key={entry.id}>
                <TableCell className="hidden whitespace-nowrap text-mute sm:table-cell">{formatEntryDay(entry.day)}</TableCell>
                <TableCell>
                  <EntryDetails entry={entry} />
                </TableCell>
                <TableCell className="hidden whitespace-nowrap md:table-cell">{entryWho(entry)}</TableCell>
                <TableCell numeric className="whitespace-nowrap">
                  <AmountCell entry={entry} />
                </TableCell>
                <TableCell className="text-right">
                  <RestoreFinanceEntryButton id={entry.id} summary={entrySummary(entry)} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Card>
  );
}
