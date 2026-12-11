import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { SETUP_STEPS, agoText, funnelPeriodOf, percentOf, setupStepOf, storeStage, summarizeSetup, type StoreProgress } from "@/lib/admin/setup-funnel-rules";
import { churnRate, matchesSubFilter, subFilterOf, trialToPaid } from "@/lib/admin/subscription-rules";
import type { StoreAccess } from "@/lib/plans/access";

const day = (n: number) => new Date(Date.UTC(2026, 11, n));
const NOW = day(20);

function progress(done: Partial<Record<(typeof SETUP_STEPS)[number], Date | true>>): StoreProgress {
  const step = (key: (typeof SETUP_STEPS)[number]) => {
    const value = done[key];
    return { done: value !== undefined, at: value instanceof Date ? value : null };
  };
  return { createdAt: day(1), details: step("details"), product: step("product"), payments: step("payments"), published: step("published"), first_sale: step("first_sale"), paid_plan: step("paid_plan") };
}

describe("setup funnel (D-162)", () => {
  it("a new signup is stuck at store details, waiting since signup", () => {
    expect(storeStage(progress({}), NOW)).toEqual({ stuckAt: "details", doneCount: 0, since: day(1), days: 19 });
  });

  it("waits since the last dated step it finished", () => {
    const stage = storeStage(progress({ details: day(3), product: day(10) }), NOW);
    expect(stage.stuckAt).toBe("payments");
    expect(stage.doneCount).toBe(2);
    expect(stage.days).toBe(10);
  });

  it("a later step done out of order still counts, but the first missing step is where it is stuck", () => {
    const stage = storeStage(progress({ details: true, payments: day(5), published: true }), NOW);
    expect(stage.stuckAt).toBe("product");
    expect(stage.doneCount).toBe(3);
    expect(stage.days).toBe(15);
  });

  it("every step done means stuck nowhere", () => {
    const all = Object.fromEntries(SETUP_STEPS.map((step) => [step, true])) as Record<(typeof SETUP_STEPS)[number], true>;
    expect(storeStage(progress(all), NOW).stuckAt).toBeNull();
  });

  it("counts how many did each step and how many are stuck before it", () => {
    const rows = [progress({}), progress({ details: true }), progress({ details: true, product: true }), progress({ details: true, payments: true })].map((p) => ({ progress: p, stage: storeStage(p, NOW) }));
    const summary = summarizeSetup(rows);
    expect(summary.signups).toBe(4);
    expect(summary.steps.find((row) => row.step === "details")).toEqual({ step: "details", reached: 3, stuck: 1 });
    expect(summary.steps.find((row) => row.step === "product")).toEqual({ step: "product", reached: 1, stuck: 2 });
    expect(summary.steps.find((row) => row.step === "payments")).toEqual({ step: "payments", reached: 1, stuck: 1 });
    expect(summary.complete).toBe(0);
  });

  it("reads the URL filters safely", () => {
    expect(funnelPeriodOf("90")).toBe("90");
    expect(funnelPeriodOf("365")).toBe("30");
    expect(funnelPeriodOf(["7"])).toBe("30");
    expect(setupStepOf("payments")).toBe("payments");
    expect(setupStepOf("complete")).toBe("complete");
    expect(setupStepOf("$where")).toBeNull();
  });

  it("formats shares and ages", () => {
    expect(percentOf(1, 3)).toBe("33%");
    expect(percentOf(1, 0)).toBe("-");
    expect(agoText(null, NOW)).toBe("never");
    expect(agoText(new Date(NOW.getTime() - 3600_000), NOW)).toBe("today");
    expect(agoText(day(19), NOW)).toBe("yesterday");
    expect(agoText(day(15), NOW)).toBe("5 days ago");
  });
});

const access = (over: Partial<StoreAccess>): StoreAccess => ({ state: "trial", endsAt: null, daysLeft: null, plan: null, cancelsAtPeriodEnd: false, ...over });

describe("subscriptions (D-162)", () => {
  it("puts each store in the right groups", () => {
    const trialSoon = access({ state: "trial", daysLeft: 3 });
    expect(matchesSubFilter(trialSoon, "trial")).toBe(true);
    expect(matchesSubFilter(trialSoon, "trial_ending")).toBe(true);
    expect(matchesSubFilter(access({ state: "trial", daysLeft: 20 }), "trial_ending")).toBe(false);
    const cancelling = access({ state: "active", plan: "pro", cancelsAtPeriodEnd: true });
    expect(matchesSubFilter(cancelling, "paid")).toBe(true);
    expect(matchesSubFilter(cancelling, "cancelling")).toBe(true);
    expect(matchesSubFilter(access({ state: "past_due", plan: "starter" }), "past_due")).toBe(true);
    expect(matchesSubFilter(access({ state: "past_due", plan: "starter" }), "paid")).toBe(true);
    expect(matchesSubFilter(access({ state: "paused" }), "paused")).toBe(true);
    expect(matchesSubFilter(access({ state: "suspended" }), "all")).toBe(false);
  });

  it("works out trial to paid and churn, with no division by zero", () => {
    expect(trialToPaid(0, 0)).toBeNull();
    expect(trialToPaid(10, 3)).toBeCloseTo(0.3);
    expect(churnRate(0, 0)).toBeNull();
    expect(churnRate(1, 9)).toBeCloseTo(0.1);
  });

  it("reads the group from the URL safely", () => {
    expect(subFilterOf("cancelling")).toBe("cancelling");
    expect(subFilterOf("everything")).toBe("all");
  });
});
