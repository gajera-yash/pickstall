// The creator setup funnel (D-162): the steps a new creator goes through, in order, and where each
// one is stuck. Pure and client-safe; `lib/admin/setup-funnel.ts` reads the data behind it.

export const SETUP_STEPS = ["details", "product", "payments", "published", "first_sale", "paid_plan"] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

export const SETUP_STEP_LABELS: Record<SetupStep, string> = {
  details: "Store details",
  product: "First product",
  payments: "Payments",
  published: "Published",
  first_sale: "First sale",
  paid_plan: "Paid plan",
};

/** One line for the admin: what a creator stuck before this step has not done yet. */
export const SETUP_STEP_STUCK: Record<SetupStep, string> = {
  details: "Signed up, has not saved store details",
  product: "Has no product yet",
  payments: "Has not connected PayPal or Stripe",
  published: "Has not published the store",
  first_sale: "Live, no sale yet",
  paid_plan: "Selling, still on a free plan",
};

/** What one store has done, each with when (null = not done, or done before dates were kept). */
export type StoreProgress = {
  createdAt: Date;
  details: { done: boolean; at: Date | null };
  product: { done: boolean; at: Date | null };
  payments: { done: boolean; at: Date | null };
  published: { done: boolean; at: Date | null };
  first_sale: { done: boolean; at: Date | null };
  paid_plan: { done: boolean; at: Date | null };
};

export type StoreStage = {
  /** The first step not done, in order; null when every step is done. */
  stuckAt: SetupStep | null;
  doneCount: number;
  /** Since when the store has been waiting at `stuckAt`: the last dated step it finished, or signup. */
  since: Date;
  /** Whole days since `since`. */
  days: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Where one store is in setup. A later step done out of order still counts as done. */
export function storeStage(progress: StoreProgress, now: Date): StoreStage {
  const stuckAt = SETUP_STEPS.find((step) => !progress[step].done) ?? null;
  const doneCount = SETUP_STEPS.filter((step) => progress[step].done).length;
  let since = progress.createdAt;
  for (const step of SETUP_STEPS) {
    const at = progress[step].at;
    if (progress[step].done && at && at > since) since = at;
  }
  return { stuckAt, doneCount, since, days: Math.max(0, Math.floor((now.getTime() - since.getTime()) / DAY_MS)) };
}

export type FunnelStepCount = { step: SetupStep; reached: number; stuck: number };
export type SetupFunnelSummary = { signups: number; steps: FunnelStepCount[]; complete: number };

/** For each step: how many stores did it, and how many are stuck right before it. */
export function summarizeSetup(stages: { progress: StoreProgress; stage: StoreStage }[]): SetupFunnelSummary {
  const steps = SETUP_STEPS.map((step) => ({
    step,
    reached: stages.filter((row) => row.progress[step].done).length,
    stuck: stages.filter((row) => row.stage.stuckAt === step).length,
  }));
  return { signups: stages.length, steps, complete: stages.filter((row) => row.stage.stuckAt === null).length };
}

/** "42%" of the whole, or "-" when there is nothing to divide by. */
export function percentOf(part: number, whole: number): string {
  return whole === 0 ? "-" : `${Math.round((part / whole) * 100)}%`;
}

/** Signup periods the funnel can show. */
export const FUNNEL_PERIODS = ["7", "30", "90", "all"] as const;
export type FunnelPeriod = (typeof FUNNEL_PERIODS)[number];
export const FUNNEL_PERIOD_LABELS: Record<FunnelPeriod, string> = { "7": "7 days", "30": "30 days", "90": "90 days", all: "All time" };

export function funnelPeriodOf(value: unknown): FunnelPeriod {
  return typeof value === "string" && (FUNNEL_PERIODS as readonly string[]).includes(value) ? (value as FunnelPeriod) : "30";
}

export function setupStepOf(value: unknown): SetupStep | "complete" | null {
  if (value === "complete") return "complete";
  return typeof value === "string" && (SETUP_STEPS as readonly string[]).includes(value) ? (value as SetupStep) : null;
}

/** "today", "yesterday", "5 days ago", or "never" for a missing date. */
export function agoText(at: Date | null, now: Date): string {
  if (!at) return "never";
  const days = Math.floor((now.getTime() - at.getTime()) / DAY_MS);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return `${days} days ago`;
}
