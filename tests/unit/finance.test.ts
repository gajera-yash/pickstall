import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  financeEntries: { insertOne: vi.fn(async () => ({ acknowledged: true })), updateOne: vi.fn(), findOneAndUpdate: vi.fn() },
}));
const audit = vi.hoisted(() => ({ recordAudit: vi.fn(async () => undefined) }));
const guard = vi.hoisted(() => ({ requireAdmin: vi.fn(async () => ({ id: "admin:yash", username: "yash" })) }));
const limits = vi.hoisted(() => ({ takeRateLimit: vi.fn(async () => true) }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/db/collections", () => ({ collections: vi.fn(async () => db) }));
vi.mock("@/lib/audit/log", () => audit);
vi.mock("@/lib/admin/guard", () => guard);
vi.mock("@/lib/rate-limit", () => ({ rateLimitKey: (...parts: string[]) => parts.join(":"), takeRateLimit: limits.takeRateLimit }));
vi.mock("@/lib/request-ip", () => ({ getClientIpHash: vi.fn(async () => "iphash") }));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn(), warn: vi.fn() } }));

import { FINANCE_PARTNERS } from "@/lib/config";
import { deleteFinanceEntryAction, saveFinanceEntryAction } from "@/lib/finance/actions";
import { financeCsv } from "@/lib/finance/csv";
import { entryToForm, parseFinanceEntry, type FinanceEntry, type FinanceEntryValues } from "@/lib/finance/entry";
import { formatInr } from "@/lib/finance/options";
import { chartMonths, indiaToday, isRealDay, resolvePeriod } from "@/lib/finance/periods";
import { fairShares, filterEntries, monthlyTotals, partnerBalances, periodTotals, settleUp } from "@/lib/finance/summary";

const TODAY = "2026-12-07";
const ID = "11111111-1111-4111-8111-111111111111";

const form = (overrides: Record<string, unknown> = {}) => ({
  kind: "expense",
  day: "2026-12-01",
  amount: "1,499.50",
  category: "hosting",
  party: "yash",
  counterparty: "Vercel",
  description: "Pro plan",
  method: "card",
  reference: "INV-1",
  ...overrides,
});

function entry(values: Partial<FinanceEntryValues>): FinanceEntryValues {
  return { kind: "expense", day: "2026-12-01", amountCents: 0, original: null, category: "hosting", party: "yash", toParty: null, counterparty: "", description: "", method: "upi", reference: "", ...values };
}

describe("finance config (D-154)", () => {
  it("partner shares add up to 100 and ids are unique", () => {
    expect(FINANCE_PARTNERS.reduce((sum, partner) => sum + partner.sharePercent, 0)).toBe(100);
    expect(new Set(FINANCE_PARTNERS.map((partner) => partner.id)).size).toBe(FINANCE_PARTNERS.length);
  });

  it("formats rupees with Indian grouping", () => {
    expect(formatInr(12_345_600)).toBe("₹1,23,456");
    expect(formatInr(9950)).toBe("₹99.50");
  });
});

describe("parseFinanceEntry (D-154)", () => {
  it("accepts an expense and stores the amount in paise", () => {
    const result = parseFinanceEntry(form(), TODAY);
    expect(result).toEqual({
      ok: true,
      data: { kind: "expense", day: "2026-12-01", amountCents: 149_950, original: null, category: "hosting", party: "yash", toParty: null, counterparty: "Vercel", description: "Pro plan", method: "card", reference: "INV-1" },
    });
  });

  it("keeps a foreign bill amount next to the rupees paid", () => {
    const result = parseFinanceEntry(form({ originalAmount: "20", originalCurrency: "usd" }), TODAY);
    expect(result.ok && result.data.original).toEqual({ cents: 2000, currency: "usd" });
  });

  it("strips HTML and control characters and cuts long text", () => {
    const result = parseFinanceEntry(form({ counterparty: "<b>Vercel</b>\u0007 Inc", description: "x".repeat(600) }), TODAY);
    expect(result.ok && result.data.counterparty).toBe("Vercel Inc");
    expect(result.ok && result.data.description.length).toBe(500);
  });

  it("reports every problem at once", () => {
    const result = parseFinanceEntry(form({ day: "2026-12-31", amount: "-5", category: "plans", party: "someone" }), TODAY);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.fields ?? {}).sort()).toEqual(["amount", "category", "day", "party"]);
  });

  it("refuses impossible dates, zero and huge amounts", () => {
    expect(parseFinanceEntry(form({ day: "2026-02-30" }), TODAY)).toMatchObject({ ok: false, field: "day" });
    expect(parseFinanceEntry(form({ amount: "0" }), TODAY)).toMatchObject({ ok: false, field: "amount" });
    expect(parseFinanceEntry(form({ amount: "100000001" }), TODAY)).toMatchObject({ ok: false, field: "amount" });
  });

  it("checks transfers: a receiver other than the sender, and no category", () => {
    expect(parseFinanceEntry(form({ kind: "transfer", toParty: "yash" }), TODAY)).toMatchObject({ ok: false, field: "toParty" });
    const result = parseFinanceEntry(form({ kind: "transfer", party: "manish", toParty: "yash", category: "hosting" }), TODAY);
    expect(result.ok && result.data).toMatchObject({ kind: "transfer", category: null, toParty: "yash", counterparty: "" });
  });

  it("round-trips through the edit form", () => {
    const first = parseFinanceEntry(form({ originalAmount: "19.99" }), TODAY);
    if (!first.ok) throw new Error("expected ok");
    expect(parseFinanceEntry(entryToForm(first.data), TODAY)).toEqual(first);
  });
});

describe("finance periods (D-154)", () => {
  it("reads India's date", () => {
    expect(indiaToday(new Date("2026-12-07T20:00:00Z"))).toBe("2026-12-08");
    expect(isRealDay("2028-02-29")).toBe(true);
    expect(isRealDay("2027-02-29")).toBe(false);
  });

  it("resolves months and India's April-March financial years", () => {
    expect(resolvePeriod(undefined, TODAY)).toMatchObject({ key: "month", from: "2026-12-01", to: "2026-12-31" });
    expect(resolvePeriod("last-month", "2026-01-15")).toMatchObject({ from: "2025-12-01", to: "2025-12-31" });
    expect(resolvePeriod("fy", "2027-02-10")).toMatchObject({ label: "FY 2026-27", from: "2026-04-01", to: "2027-03-31" });
    expect(resolvePeriod("last-fy", TODAY)).toMatchObject({ from: "2025-04-01", to: "2026-03-31" });
    expect(resolvePeriod("2026-02", TODAY)).toMatchObject({ from: "2026-02-01", to: "2026-02-28" });
    expect(resolvePeriod("2026-13", TODAY).key).toBe("month");
    expect(resolvePeriod("all", TODAY)).toMatchObject({ from: null, to: null });
  });

  it("charts a financial year's own months, otherwise the 12 months up to the period", () => {
    expect(chartMonths(resolvePeriod("fy", TODAY), TODAY)).toEqual(["2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12", "2027-01", "2027-02", "2027-03"]);
    const months = chartMonths(resolvePeriod("2026-03", TODAY), TODAY);
    expect([months[0], months.at(-1)]).toEqual(["2025-04", "2026-03"]);
  });
});

describe("partner balances (D-154)", () => {
  it("splits expenses 50/50: whoever paid less owes half the difference", () => {
    const balances = partnerBalances([entry({ amountCents: 10_000, party: "yash" }), entry({ amountCents: 4_000, party: "manish" })]);
    expect(balances.partners.map((row) => row.balanceCents)).toEqual([3_000, -3_000]);
    expect(balances.settlements).toEqual([{ from: "manish", to: "yash", cents: 3_000 }]);
  });

  it("a settlement transfer squares the partners up", () => {
    const balances = partnerBalances([
      entry({ amountCents: 10_000, party: "yash" }),
      entry({ amountCents: 4_000, party: "manish" }),
      entry({ kind: "transfer", category: null, amountCents: 3_000, party: "manish", toParty: "yash" }),
    ]);
    expect(balances.settlements).toEqual([]);
    expect(balances.partners.map((row) => row.positionCents)).toEqual([7_000, 7_000]);
  });

  it("income a partner keeps counts against them", () => {
    const balances = partnerBalances([entry({ amountCents: 10_000, party: "yash" }), entry({ kind: "income", category: "plans", amountCents: 6_000, party: "yash" })]);
    // The business cost 4,000 net; Yash carried all of it, so Manishfuva owes 2,000.
    expect(balances.settlements).toEqual([{ from: "manish", to: "yash", cents: 2_000 }]);
  });

  it("company account money belongs to neither partner", () => {
    const balances = partnerBalances([
      entry({ kind: "transfer", category: null, amountCents: 50_000, party: "yash", toParty: "company" }),
      entry({ kind: "transfer", category: null, amountCents: 50_000, party: "manish", toParty: "company" }),
      entry({ amountCents: 20_000, party: "company" }),
    ]);
    expect(balances.companyCashCents).toBe(80_000);
    expect(balances.settlements).toEqual([]);
  });

  it("splits odd paise so both partners see the same amount", () => {
    const balances = partnerBalances([entry({ amountCents: 203_305, party: "yash" })]);
    expect(balances.partners.map((row) => row.balanceCents)).toEqual([101_652, -101_652]);
    expect(balances.settlements).toEqual([{ from: "manish", to: "yash", cents: 101_652 }]);
  });

  it("fair shares always add up to the total", () => {
    expect(fairShares(203_305, [50, 50])).toEqual([101_653, 101_652]);
    expect(fairShares(-203_305, [50, 50])).toEqual([-101_652, -101_653]);
    expect(fairShares(100, [33, 33, 34])).toEqual([33, 33, 34]);
    expect(fairShares(1, [33, 33, 34])).toEqual([0, 0, 1]);
  });

  it("ignores rounding below a rupee", () => {
    expect(partnerBalances([entry({ amountCents: 101, party: "yash" })]).settlements).toEqual([]);
    expect(settleUp([{ id: "yash", balanceCents: 99 }, { id: "manish", balanceCents: -99 }])).toEqual([]);
  });
});

describe("period totals (D-154)", () => {
  const entries = [
    entry({ day: "2026-11-30", amountCents: 1_000, category: "domains" }),
    entry({ day: "2026-12-01", amountCents: 5_000, category: "hosting", party: "manish" }),
    entry({ day: "2026-12-02", amountCents: 2_000, category: "marketing" }),
    entry({ day: "2026-12-03", kind: "income", category: "plans", amountCents: 9_000 }),
    entry({ day: "2026-12-04", kind: "transfer", category: null, amountCents: 7_000, party: "manish", toParty: "yash" }),
  ];

  it("adds expenses and income inside the period only; transfers are neither", () => {
    const totals = periodTotals(entries, resolvePeriod("month", TODAY));
    expect(totals).toMatchObject({ expenseCents: 7_000, incomeCents: 9_000, netCents: 2_000, entries: 4 });
    expect(totals.expenseByCategory).toEqual([
      { category: "hosting", cents: 5_000 },
      { category: "marketing", cents: 2_000 },
    ]);
    expect(totals.expenseByParty).toEqual([
      { party: "manish", cents: 5_000 },
      { party: "yash", cents: 2_000 },
    ]);
  });

  it("totals each month", () => {
    expect(monthlyTotals(entries, ["2026-11", "2026-12"])).toEqual([
      { month: "2026-11", expenseCents: 1_000, incomeCents: 0, netCents: -1_000 },
      { month: "2026-12", expenseCents: 7_000, incomeCents: 9_000, netCents: 2_000 },
    ]);
  });

  it("filters by kind, either side of a transfer, category and text", () => {
    expect(filterEntries(entries, { party: "yash" })).toHaveLength(4);
    expect(filterEntries(entries, { kind: "income" })).toHaveLength(1);
    expect(filterEntries(entries, { category: "hosting" })).toHaveLength(1);
    expect(filterEntries([entry({ counterparty: "Google Ads" })], { q: "google" })).toHaveLength(1);
  });
});

describe("finance CSV (D-154)", () => {
  it("neutralizes formulas and keeps expenses as negative numbers", () => {
    const row: FinanceEntry = { ...entry({ amountCents: 149_950, counterparty: "=HYPERLINK(1)" }), id: ID, createdBy: "admin:yash", updatedAt: new Date(), deletedAt: null };
    const csv = financeCsv([row]);
    expect(csv).toContain(`"'=HYPERLINK(1)"`);
    expect(csv).toContain(`"1499.5","-1499.5"`);
  });
});

describe("finance actions (D-154)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("require an admin before anything else", async () => {
    guard.requireAdmin.mockRejectedValueOnce(new Error("NEXT_REDIRECT"));
    await expect(saveFinanceEntryAction({ entry: form() })).rejects.toThrow("NEXT_REDIRECT");
    expect(db.financeEntries.insertOne).not.toHaveBeenCalled();
  });

  it("save a new entry and audit it without its text", async () => {
    const result = await saveFinanceEntryAction({ entry: form() });
    expect(result.ok).toBe(true);
    expect(db.financeEntries.insertOne).toHaveBeenCalledWith(expect.objectContaining({ amountCents: 149_950, createdBy: "admin:yash" }));
    expect(audit.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "admin.finance_entry_added", meta: expect.not.objectContaining({ counterparty: expect.anything() }) }));
  });

  it("only change entries that are not deleted", async () => {
    db.financeEntries.updateOne.mockResolvedValueOnce({ matchedCount: 0 });
    const result = await saveFinanceEntryAction({ id: ID, entry: form() });
    expect(result).toMatchObject({ ok: false });
    expect(db.financeEntries.updateOne).toHaveBeenCalledWith({ _id: ID, deletedAt: { $exists: false } }, expect.anything());
    expect(audit.recordAudit).not.toHaveBeenCalled();
  });

  it("return field errors without saving", async () => {
    const result = await saveFinanceEntryAction({ entry: form({ amount: "abc" }) });
    expect(result).toMatchObject({ ok: false, field: "amount" });
    expect(db.financeEntries.insertOne).not.toHaveBeenCalled();
  });

  it("delete keeps the entry, marked deleted, and audits it", async () => {
    db.financeEntries.findOneAndUpdate.mockResolvedValueOnce({ kind: "expense", amountCents: 500 });
    expect(await deleteFinanceEntryAction({ id: ID })).toEqual({ ok: true, data: null });
    expect(db.financeEntries.findOneAndUpdate).toHaveBeenCalledWith({ _id: ID, deletedAt: { $exists: false } }, expect.objectContaining({ $set: expect.objectContaining({ deletedBy: "admin:yash" }) }), expect.anything());
    expect(audit.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "admin.finance_entry_deleted" }));
  });

  it("are rate limited", async () => {
    limits.takeRateLimit.mockResolvedValueOnce(false);
    expect(await saveFinanceEntryAction({ entry: form() })).toMatchObject({ ok: false });
    expect(db.financeEntries.insertOne).not.toHaveBeenCalled();
  });
});
