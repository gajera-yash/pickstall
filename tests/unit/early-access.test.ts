import { afterEach, describe, expect, it, vi } from "vitest";

// D-160: launch start in India time, free time from launch day, payments and publishing closed on the
// live site until payments are live, the checklist that does not wait for them, launch-aware nudges,
// and the free-time migration's plan.

const mode = vi.hoisted(() => ({ paymentsLive: vi.fn(() => false) }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/payments/mode", () => mode);

import { buildChecklist } from "@/lib/dashboard/checklist";
import { freeTimeStart, isPrelaunch, launchStart } from "@/lib/landing/launch";
import { coachSince, dueNudgeAround } from "@/lib/marketing/activation/rules";
import { PAYMENTS_CLOSED_MESSAGE, paymentsOpenForCreators } from "@/lib/payments/open";
import { launchStartOf, planFreeTime } from "../../scripts/lib/early-access-free-time.mjs";

const DAY = 24 * 60 * 60 * 1000;
const START = launchStart();

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("launch start and free time", () => {
  it("starts at midnight India time on 1 January 2027", () => {
    expect(START.toISOString()).toBe("2026-12-31T18:30:00.000Z");
    expect(launchStartOf("2027-01-01").toISOString()).toBe(START.toISOString());
    expect(isPrelaunch(new Date(START.getTime() - 1))).toBe(true);
    expect(isPrelaunch(START)).toBe(false);
  });

  it("counts free time from launch day for early signups only", () => {
    expect(freeTimeStart(new Date("2026-12-10T06:00:00.000Z")).toISOString()).toBe(START.toISOString());
    const later = new Date("2027-01-05T06:00:00.000Z");
    expect(freeTimeStart(later)).toBe(later);
  });
});

describe("payments and publishing on the live site", () => {
  it("stay open in development and the sandbox", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(paymentsOpenForCreators()).toBe(true);
  });

  it("wait for live payments in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    mode.paymentsLive.mockReturnValueOnce(false);
    expect(paymentsOpenForCreators()).toBe(false);
    mode.paymentsLive.mockReturnValueOnce(true);
    expect(paymentsOpenForCreators()).toBe(true);
    expect(PAYMENTS_CLOSED_MESSAGE).toMatch(/28 December/);
  });
});

describe("setup checklist before live payments", () => {
  const base = { bio: "Hi", avatarUrl: null, profileSaved: true, chargesEnabled: false, isPublished: false, productCount: 1, paymentsAvailable: true };

  it("is complete after the profile and a product, with the other steps marked as opening later", () => {
    const list = buildChecklist({ ...base, paymentsOpen: false, paymentsOpenLabel: "28 December" });
    expect(list.complete).toBe(true);
    expect(list.requiredCount).toBe(2);
    const payments = list.items.find((item) => item.id === "connect-payments");
    expect(payments).toMatchObject({ available: false, waitNote: expect.stringMatching(/28 December/) });
    expect(list.items.find((item) => item.id === "publish")?.available).toBe(false);
  });

  it("asks for payments and publishing again once they open", () => {
    const list = buildChecklist({ ...base, paymentsOpen: true });
    expect(list.complete).toBe(false);
    expect(list.next?.id).toBe("connect-payments");
  });

  it("keeps steps already done counted as done", () => {
    const list = buildChecklist({ ...base, chargesEnabled: true, isPublished: true, paymentsOpen: false });
    expect(list.items.filter((item) => item.done).map((item) => item.id)).toEqual(["store-setup", "first-product", "connect-payments", "publish"]);
  });
});

describe("nudges around launch", () => {
  const early = new Date("2026-12-10T06:00:00.000Z");

  it("before launch: only a first nudge about adding a product", () => {
    const now = new Date("2026-12-14T06:00:00.000Z");
    expect(dueNudgeAround({ createdAt: early, step: "no_product", history: [], now, launchStart: START })).toBe(1);
    expect(dueNudgeAround({ createdAt: early, step: "no_payments", history: [], now, launchStart: START })).toBeNull();
    const sent = [{ number: 1 as const, status: "sent" as const, sentAt: new Date("2026-12-12T06:00:00.000Z") }];
    expect(dueNudgeAround({ createdAt: early, step: "no_product", history: sent, now: new Date("2026-12-20T06:00:00.000Z"), launchStart: START })).toBeNull();
  });

  it("after launch: early signups are timed from launch day", () => {
    expect(dueNudgeAround({ createdAt: early, step: "no_payments", history: [], now: new Date(START.getTime() + DAY), launchStart: START })).toBeNull();
    expect(dueNudgeAround({ createdAt: early, step: "no_payments", history: [], now: new Date(START.getTime() + 3 * DAY), launchStart: START })).toBe(1);
    const sentEarly = [{ number: 1 as const, status: "sent" as const, sentAt: new Date("2026-12-12T06:00:00.000Z") }];
    expect(dueNudgeAround({ createdAt: early, step: "no_payments", history: sentEarly, now: new Date(START.getTime() + 3 * DAY), launchStart: START })).toBe(2);
  });

  it("keeps early signups in view until 14 days after launch", () => {
    expect(coachSince(new Date(START.getTime() + 5 * DAY), START).getTime()).toBeLessThan(early.getTime());
    const muchLater = new Date(START.getTime() + 40 * DAY);
    expect(coachSince(muchLater, START).getTime()).toBe(muchLater.getTime() - 14 * DAY);
  });
});

describe("free-time migration plan", () => {
  const created = new Date("2026-11-20T06:00:00.000Z");
  const plusDays = (date: Date, days: number) => new Date(date.getTime() + days * DAY);
  const plusMonths = (date: Date, months: number) => {
    const end = new Date(date);
    end.setUTCMonth(end.getUTCMonth() + months);
    return end;
  };

  it("moves standard dates to launch day and leaves the rest alone", () => {
    const stores = [
      { _id: "a", slug: "trial-std", createdAt: created, planTier: "trial", trialEndsAt: plusDays(created, 30) },
      { _id: "b", slug: "founder-std", createdAt: created, planTier: "founding", trialEndsAt: plusDays(created, 30), foundingEndsAt: plusMonths(created, 6) },
      { _id: "c", slug: "extended", createdAt: created, planTier: "trial", trialEndsAt: plusDays(created, 60) },
      { _id: "d", slug: "short-grant", createdAt: created, planTier: "founding", trialEndsAt: plusDays(created, 30), foundingEndsAt: plusMonths(created, 3) },
      { _id: "e", slug: "returning", createdAt: created, planTier: "trial", trialEndsAt: created },
      { _id: "f", slug: "paid", createdAt: created, planTier: "trial", trialEndsAt: plusDays(created, 30), billing: { status: "active" } },
      { _id: "g", slug: "gone", createdAt: created, planTier: "trial", trialEndsAt: plusDays(created, 30), deletedAt: created },
      { _id: "h", slug: "after-launch", createdAt: plusDays(START, 2), planTier: "trial", trialEndsAt: plusDays(START, 32) },
    ];
    const { plan, skipped } = planFreeTime(stores, START) as { plan: { slug: string; set: { trialEndsAt?: Date; foundingEndsAt?: Date } }[]; skipped: { slug: string; reason: string }[] };
    expect(plan.map((item) => item.slug)).toEqual(["trial-std", "founder-std"]);
    expect(plan[0]?.set.trialEndsAt?.toISOString()).toBe(plusDays(START, 30).toISOString());
    expect(plan[1]?.set.foundingEndsAt?.toISOString()).toBe(plusMonths(START, 6).toISOString());
    expect(skipped.map((item: { slug: string; reason: string }) => `${item.slug}: ${item.reason}`)).toEqual([
      "extended: trial changed by hand",
      "short-grant: founding period changed by hand",
      "returning: returning account (no trial)",
      "paid: paid plan",
    ]);
  });

  it("does not move a date a second time", () => {
    const moved = [{ _id: "a", slug: "trial-std", createdAt: created, planTier: "trial", trialEndsAt: plusDays(START, 30) }];
    expect(planFreeTime(moved, START).plan).toEqual([]);
  });
});
