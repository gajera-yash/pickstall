// Subscriptions view for the admin (D-162): which plan state each store is in and the headline rates.
// Pure and client-safe.

import type { StoreAccess } from "@/lib/plans/access";

export const SUB_FILTERS = ["all", "trial", "trial_ending", "founding", "paid", "cancelling", "past_due", "paused"] as const;
export type SubFilter = (typeof SUB_FILTERS)[number];
export const SUB_FILTER_LABELS: Record<SubFilter, string> = {
  all: "All",
  trial: "On trial",
  trial_ending: "Trial ends in 7 days",
  founding: "Founding",
  paid: "Paying",
  cancelling: "Cancelling",
  past_due: "Payment failing",
  paused: "Trial ended, not paying",
};

export function subFilterOf(value: unknown): SubFilter {
  return typeof value === "string" && (SUB_FILTERS as readonly string[]).includes(value) ? (value as SubFilter) : "all";
}

/** True when a store with this access belongs in the filter. */
export function matchesSubFilter(access: StoreAccess, filter: SubFilter): boolean {
  switch (filter) {
    case "all":
      return access.state !== "suspended";
    case "trial":
      return access.state === "trial";
    case "trial_ending":
      return access.state === "trial" && access.daysLeft !== null && access.daysLeft <= 7;
    case "founding":
      return access.state === "founding";
    case "paid":
      return access.state === "active" || access.state === "past_due";
    case "cancelling":
      return (access.state === "active" || access.state === "past_due") && access.cancelsAtPeriodEnd;
    case "past_due":
      return access.state === "past_due";
    case "paused":
      return access.state === "paused";
  }
}

/**
 * Trial to paid: of the stores whose free trial has ended (not founding), the share that paid for a
 * plan at least once. Null when no trial has ended yet.
 */
export function trialToPaid(endedTrials: number, paidAfterTrial: number): number | null {
  return endedTrials === 0 ? null : paidAfterTrial / endedTrials;
}

/** Churn over 30 days: cancelled plans out of the plans that were paying at the start of the window. */
export function churnRate(cancelled30: number, payingNow: number): number | null {
  const base = payingNow + cancelled30;
  return base === 0 ? null : cancelled30 / base;
}

export function rateText(rate: number | null): string {
  return rate === null ? "-" : `${Math.round(rate * 100)}%`;
}
