import { describe, expect, it } from "vitest";

// D-153: the pure rules behind the admin's money and filters.

import { accessMatches, averageCents, changeLabel, changePercent, dayRange, effectivePriceCents, moneyOf, parseCreatorFilters, parseOrderFilters, parsePeriod, parseProductFilters } from "@/lib/admin/sales-rules";
import type { StoreAccess } from "@/lib/plans/access";

const access = (state: StoreAccess["state"], plan: StoreAccess["plan"] = null): StoreAccess => ({ state, plan, endsAt: null, daysLeft: null, cancelsAtPeriodEnd: false });

describe("money rules", () => {
  it("use the sale price only when it is below the regular price", () => {
    expect(effectivePriceCents({ priceCents: 5000, salePriceCents: 3000 })).toBe(3000);
    expect(effectivePriceCents({ priceCents: 5000, salePriceCents: null })).toBe(5000);
    expect(effectivePriceCents({ priceCents: 5000, salePriceCents: 6000 })).toBe(5000);
    expect(effectivePriceCents({ priceCents: 5000, salePriceCents: 0 })).toBe(0);
  });

  it("list net or refunds per currency, biggest first, without zero rows", () => {
    const rows = [
      { currency: "usd", grossCents: 1000, refundedCents: 0, netCents: 1000, orders: 1 },
      { currency: "inr", grossCents: 90000, refundedCents: 90000, netCents: 0, orders: 1 },
    ];
    expect(moneyOf(rows, "netCents")).toEqual([{ currency: "usd", cents: 1000 }]);
    expect(moneyOf(rows, "refundedCents")).toEqual([{ currency: "inr", cents: 90000 }]);
  });

  it("measure change against the period before", () => {
    expect(changePercent(150, 100)).toBe(50);
    expect(changePercent(50, 100)).toBe(-50);
    expect(changePercent(10, 0)).toBeNull();
    expect([changeLabel(150, 100), changeLabel(50, 100), changeLabel(10, 0), changeLabel(0, 0)]).toEqual(["+50%", "-50%", "new", "0%"]);
    expect([averageCents(1000, 3), averageCents(0, 0)]).toEqual([333, null]);
  });
});

describe("filters from the URL", () => {
  it("accept only known periods, states, sorts and pages", () => {
    expect([parsePeriod("7"), parsePeriod("90"), parsePeriod("365"), parsePeriod(undefined), parsePeriod(["7", "30"])]).toEqual([7, 90, 30, 30, 7]);
    expect(parseCreatorFilters({ state: "paused", live: "draft", sort: "sales", page: "3", q: "  maya " })).toEqual({ q: "maya", state: "paused", live: "draft", sort: "sales", page: 3 });
    expect(parseCreatorFilters({ state: "admin", live: "yes", sort: "$where", page: "-1" })).toEqual({ q: undefined, state: undefined, live: undefined, sort: "newest", page: 1 });
    expect(parseProductFilters({ status: "archived", type: "course" })).toEqual({ q: undefined, status: "archived", type: "course" });
    expect(parseProductFilters({ status: { $ne: 1 } as never, type: "physical" })).toEqual({ q: undefined, status: undefined, type: undefined });
  });

  it("read order filters, turn a reversed range around and ignore bad dates", () => {
    expect(parseOrderFilters({ status: "refunded", provider: "paypal", mode: "test", from: "2026-12-01", to: "2026-11-01" })).toMatchObject({ status: "refunded", provider: "paypal", mode: "test", from: "2026-11-01", to: "2026-12-01" });
    expect(parseOrderFilters({ status: "lost", provider: "cash", mode: "maybe", from: "yesterday", before: "nope" })).toEqual({ q: undefined, status: undefined, provider: undefined, mode: undefined, from: undefined, to: undefined, before: undefined });
    expect(dayRange({ from: "2026-12-01", to: "2026-12-01" })).toEqual({ $gte: new Date("2026-12-01T00:00:00Z"), $lt: new Date("2026-12-02T00:00:00Z") });
    expect(dayRange({})).toBeNull();
  });

  it("match plan states, counting past-due plans as paid", () => {
    expect(accessMatches(access("active", "pro"), "paid")).toBe(true);
    expect(accessMatches(access("past_due", "starter"), "paid")).toBe(true);
    expect(accessMatches(access("past_due", "starter"), "past_due")).toBe(true);
    expect(accessMatches(access("trial"), "paid")).toBe(false);
    expect(accessMatches(access("suspended", "pro"), "paid")).toBe(false);
    expect(accessMatches(access("suspended", "pro"), "suspended")).toBe(true);
  });
});
