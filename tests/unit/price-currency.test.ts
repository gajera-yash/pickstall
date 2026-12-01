import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// D-146: a price with another currency's symbol is refused, and "Convert price" suggests a price.

const mocks = vi.hoisted(() => ({ requireCreator: vi.fn(), takeRateLimit: vi.fn(), warn: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/logger", () => ({ logger: { info: vi.fn(), warn: mocks.warn, error: vi.fn() } }));
vi.mock("@/lib/auth/guards", () => ({ requireCreator: mocks.requireCreator }));
vi.mock("@/lib/rate-limit", () => ({ rateLimitKey: (...parts: string[]) => parts.join(":"), takeRateLimit: mocks.takeRateLimit }));

import { payoutInputFor } from "@/lib/affiliates/rules";
import { bumpInputFor } from "@/lib/bumps/rules";
import { CURRENCIES, type Currency } from "@/lib/config";
import { convertPriceAction } from "@/lib/exchange/actions";
import { convertAmount, rateIsCurrent } from "@/lib/exchange/rules";
import { fromCsvRow } from "@/lib/imports/rules";
import { centsToInput, parseMoneyToCents, totalsByCurrency, wrongSymbolProblem } from "@/lib/products/money";
import { discountProblem, moneyField } from "@/lib/products/schemas";
import { upsellInputFor } from "@/lib/upsells/rules";

const WRONG = "This store sells in INR, not $. Enter the amount in INR.";
const NOW = new Date("2026-12-01T10:00:00Z");

describe("another currency's symbol", () => {
  it.each([
    ["$100", "inr"],
    ["  $ 100", "inr"],
    ["＄100", "inr"],
    ["₹100", "usd"],
    ["€100", "usd"],
    ["£5", "eur"],
    ["$5", "brl"],
  ])("refuses %j in a store that sells in %s", (raw, currency) => {
    expect(parseMoneyToCents(raw, currency)).toBeNull();
    expect(wrongSymbolProblem(raw, currency)).toContain(currency.toUpperCase());
  });

  it.each([
    ["₹1,500", "inr", 150000],
    ["$100", "usd", 10000],
    ["$100", "cad", 10000],
    ["$100", "AUD", 10000],
    ["￥500", "jpy", 500],
    ["100", "inr", 10000],
  ])("still reads %j in %s", (raw, currency, amount) => {
    expect(parseMoneyToCents(raw, currency)).toBe(amount);
    expect(wrongSymbolProblem(raw, currency)).toBeNull();
  });

  it("never blocks a saved price shown again in an editor, in any currency", () => {
    for (const currency of CURRENCIES) expect([currency, parseMoneyToCents(centsToInput(100000, currency), currency)]).toEqual([currency, 100000]);
  });

  it("is explained in every form that takes an amount", () => {
    const message = (result: { success: boolean; error?: { issues: { message: string }[] } }) => result.error?.issues[0]?.message;
    const offer = { enabled: true, productId: "11111111-2222-4333-8444-555555555555", price: "$100", headline: "" };
    expect(message(moneyField("Price", "inr").safeParse("$100"))).toBe(WRONG);
    expect(discountProblem(1000000, "$100", "inr")).toBe(WRONG);
    expect(message(bumpInputFor("inr").safeParse(offer))).toBe(WRONG);
    expect(message(upsellInputFor("inr").safeParse(offer))).toBe(WRONG);
    expect(message(payoutInputFor("inr").safeParse({ amount: "$100", note: "" }))).toBe(WRONG);
  });

  it("leaves a CSV price empty with a note", () => {
    expect(fromCsvRow(["Guide", "$100"], { title: 0, price: 1, description: -1 }, "inr")).toMatchObject({ priceCents: null, priceNote: '"$100" is not in INR: set it again.' });
    expect(fromCsvRow(["Guide", "soon"], { title: 0, price: 1, description: -1 }, "inr")).toMatchObject({ priceCents: null, priceNote: '"soon" is not a price: set it again.' });
  });
});

describe("convertAmount", () => {
  const convert = (amount: number, from: Currency, to: Currency, rate: number) => convertAmount(amount, { from, to, rate, date: "2026-12-01" });

  it("converts between currencies with and without decimals", () => {
    expect(convert(10000, "usd", "inr", 92.34)).toBe(923400);
    expect(convert(1999, "usd", "jpy", 159.7)).toBe(3192); // 3192.403 yen
    expect(convert(500, "jpy", "inr", 0.5782)).toBe(28910); // ₹289.10
    expect(convert(1000, "usd", "isk", 125.75)).toBe(125800); // 1257.5 is 1258 krona, kept times 100
  });

  it("rounds half up exactly, where floats would not", () => {
    expect(convert(100, "usd", "eur", 1.005)).toBe(101);
    expect(convert(100, "usd", "eur", 1.0049999)).toBe(100);
  });

  it("reads very small and very large rates", () => {
    expect(convert(99_999_999, "idr", "usd", 5.4e-7)).toBe(54);
    expect(convert(1, "usd", "idr", 1e21)).toBeNull();
    expect(convert(1, "idr", "usd", 0.000054423)).toBe(0);
  });

  it("refuses rates and amounts that make no sense", () => {
    for (const rate of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) expect(convert(100, "usd", "inr", rate)).toBeNull();
    for (const amount of [-1, 1.5, Number.NaN]) expect(convert(amount, "usd", "inr", 90)).toBeNull();
  });
});

describe("rateIsCurrent", () => {
  it("accepts a long weekend, not an old or a future rate", () => {
    const check = (date: string) => rateIsCurrent(date, NOW);
    expect(["2026-12-01", "2026-12-02", "2026-11-26"].map(check)).toEqual([true, true, true]);
    expect(["2026-11-25", "2026-12-03", "nonsense"].map(check)).toEqual([false, false, false]);
  });
});

describe("totalsByCurrency", () => {
  it("never adds currencies together", () => {
    const amounts = [{ currency: "inr", cents: 10000 }, { currency: "usd", cents: 10000 }, { currency: "inr", cents: 500 }];
    expect(totalsByCurrency(amounts)).toEqual([{ currency: "inr", cents: 10500 }, { currency: "usd", cents: 10000 }]);
  });

  it("leaves out zero totals, but keeps one when everything was free", () => {
    expect(totalsByCurrency([{ currency: "inr", cents: 0 }, { currency: "usd", cents: 900 }])).toEqual([{ currency: "usd", cents: 900 }]);
    expect(totalsByCurrency([{ currency: "inr", cents: 0 }, { currency: "usd", cents: 0 }])).toEqual([{ currency: "inr", cents: 0 }]);
    expect(totalsByCurrency([])).toEqual([]);
  });
});

describe("convertPriceAction", () => {
  const fetchMock = vi.fn();
  const answer = (from: string, to: string, rate: number, date = "2026-12-01", status = 200) =>
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ date, base: from.toUpperCase(), quote: to.toUpperCase(), rate }), { status }));
  // Each test uses its own store currency: rates are kept between calls.
  const storeIn = (currency: Currency) => mocks.requireCreator.mockResolvedValue({ user: { id: "u1" }, store: { id: "s1", currency } });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    vi.stubGlobal("fetch", fetchMock);
    mocks.takeRateLimit.mockResolvedValue(true);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("suggests the price, sends only the currency codes and asks once an hour", async () => {
    storeIn("inr");
    answer("usd", "inr", 92.34);
    const expected = { ok: true, data: { original: "$100.00", converted: "₹9,234.00", price: "9234.00", rate: "1 USD = 92.34 INR", date: "2026-12-01" } };
    expect(await convertPriceAction({ amount: "$100", from: "usd" })).toEqual(expected);
    expect(await convertPriceAction({ amount: "100", from: "usd" })).toEqual(expected);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.frankfurter.dev/v2/rate/usd/inr");
    expect(init.body).toBeUndefined();
    expect(init.headers).toEqual({ Accept: "application/json" });

    vi.setSystemTime(new Date(NOW.getTime() + 61 * 60_000));
    await convertPriceAction({ amount: "100", from: "usd" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("always converts to the signed-in creator's own currency", async () => {
    storeIn("gbp");
    answer("usd", "gbp", 0.75);
    expect(await convertPriceAction({ amount: "100", from: "usd", to: "inr", storeId: "s2" })).toMatchObject({ ok: true, data: { converted: "£75.00" } });
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://api.frankfurter.dev/v2/rate/usd/gbp");
  });

  it("gives no price when the rate is old, wrong, refused or unreachable", async () => {
    storeIn("sek");
    const failed = { ok: false, error: "We couldn't get today's rate. Try again later, or enter the price yourself." };
    answer("usd", "sek", 10, "2026-11-20");
    expect(await convertPriceAction({ amount: "100", from: "usd" })).toEqual(failed);
    answer("usd", "nok", 10);
    expect(await convertPriceAction({ amount: "100", from: "usd" })).toEqual(failed);
    answer("usd", "sek", 0);
    expect(await convertPriceAction({ amount: "100", from: "usd" })).toEqual(failed);
    answer("usd", "sek", 10, "2026-12-01", 422);
    expect(await convertPriceAction({ amount: "100", from: "usd" })).toEqual(failed);
    fetchMock.mockRejectedValue(new TypeError("offline"));
    expect(await convertPriceAction({ amount: "100", from: "usd" })).toEqual(failed);
    // A failure is not kept: the next good answer works. The log never has the price.
    answer("usd", "sek", 10);
    expect(await convertPriceAction({ amount: "777", from: "usd" })).toMatchObject({ ok: true });
    expect(JSON.stringify(mocks.warn.mock.calls)).not.toContain("777");
  });

  it("checks the amount before asking for a rate", async () => {
    storeIn("inr");
    for (const amount of ["", "0", "-5", "abc", "₹100"]) expect([amount, await convertPriceAction({ amount, from: "eur" })]).toMatchObject([amount, { ok: false, field: "amount" }]);
    expect(await convertPriceAction({ amount: "5", from: "inr" })).toMatchObject({ ok: false, field: "from" });
    expect(await convertPriceAction({ amount: "5", from: "../../x" })).toMatchObject({ ok: false });
    expect(await convertPriceAction(null)).toMatchObject({ ok: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("checks the converted price against the store currency's limits", async () => {
    storeIn("usd");
    answer("inr", "usd", 0.0108);
    expect(await convertPriceAction({ amount: "10", from: "inr" })).toMatchObject({ ok: false, field: "amount", error: expect.stringContaining("$0.50") });
    expect(await convertPriceAction({ amount: "0.20", from: "inr" })).toMatchObject({ ok: false, field: "amount", error: "This amount is too small to convert." });
  });

  it("is limited per creator", async () => {
    storeIn("inr");
    mocks.takeRateLimit.mockResolvedValue(false);
    expect(await convertPriceAction({ amount: "100", from: "chf" })).toMatchObject({ ok: false, error: expect.stringContaining("Too many") });
    expect(mocks.takeRateLimit.mock.calls[0]?.[0]).toBe("exchange:owner:u1");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
