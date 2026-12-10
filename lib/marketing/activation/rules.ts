import { z } from "zod";

import { BASE_NUMBERS, contentTextProblem, tidyText } from "@/lib/marketing/content/rules";

// The activation coach (D-157, marketing block M6). Client-safe and pure: where a creator is stuck,
// when a nudge is due, the limits and the honesty checks on every nudge email.

export const NUDGE_STEPS = ["no_product", "no_payments", "not_published"] as const;
export type NudgeStep = (typeof NUDGE_STEPS)[number];

export const NUDGE_STEP_LABELS: Record<NudgeStep, string> = {
  no_product: "No product yet",
  no_payments: "Payments not connected",
  not_published: "Not published yet",
};

/** Where each step's button in the email goes (paths on our own site). */
export const NUDGE_STEP_PATHS: Record<NudgeStep, string> = {
  no_product: "/dashboard/products/new",
  no_payments: "/dashboard/settings/payments",
  not_published: "/dashboard",
};

export const NUDGE_STEP_BUTTONS: Record<NudgeStep, string> = {
  no_product: "Add your first product",
  no_payments: "Connect payments",
  not_published: "Publish your store",
};

/** The first nudge goes 48 hours after signup, the second 5 days after the first; stores older than 14 days are left alone. */
export const FIRST_NUDGE_AFTER_HOURS = 48;
export const SECOND_NUDGE_AFTER_DAYS = 5;
export const COACH_WINDOW_DAYS = 14;
/** The sender name on nudges; replies go to the support inbox (founder's choice, 2026-12-09). */
export const COACH_SENDER_NAME = "Yash from Pickstall";

export const NUDGE_LIMITS = { subject: 90, body: 900, bodyMin: 60 } as const;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export type StoreProgress = { productCount: number; paymentConnected: boolean; published: boolean };

/** The first step a store has not done yet, or null when it is published (nothing to nudge). */
export function stuckStep(progress: StoreProgress): NudgeStep | null {
  if (progress.published) return null;
  if (progress.productCount === 0) return "no_product";
  if (!progress.paymentConnected) return "no_payments";
  return "not_published";
}

export type NudgeHistory = { number: 1 | 2; status: "draft" | "sent" | "skipped"; sentAt?: Date | null }[];

/**
 * Which nudge is due for a store created at `createdAt`, or null. The first: 48 hours to 14 days after
 * signup, if none exists. The second: only after the first was sent, 5 days later, if none exists.
 * A draft or skipped first nudge means nothing more is due.
 */
export function dueNudge(createdAt: Date, history: NudgeHistory, now: Date): 1 | 2 | null {
  const age = now.getTime() - createdAt.getTime();
  if (age < FIRST_NUDGE_AFTER_HOURS * HOUR_MS || age > COACH_WINDOW_DAYS * DAY_MS) return null;
  const first = history.find((nudge) => nudge.number === 1);
  if (!first) return 1;
  if (history.some((nudge) => nudge.number === 2)) return null;
  if (first.status !== "sent" || !first.sentAt) return null;
  return now.getTime() - first.sentAt.getTime() >= SECOND_NUDGE_AFTER_DAYS * DAY_MS ? 2 : null;
}

/**
 * The due nudge with early access in mind (D-160). Before launch only a first "add a product" nudge
 * goes out (payments and publishing are not open yet). From launch day, a store made before it is
 * timed from launch day, so early creators get their payment and publish nudges after all.
 */
export function dueNudgeAround(input: { createdAt: Date; step: NudgeStep; history: NudgeHistory; now: Date; launchStart: Date }): 1 | 2 | null {
  const { createdAt, step, history, now, launchStart } = input;
  if (now.getTime() < launchStart.getTime()) {
    const due = dueNudge(createdAt, history, now);
    return due === 1 && step === "no_product" ? 1 : null;
  }
  const base = createdAt.getTime() < launchStart.getTime() ? launchStart : createdAt;
  return dueNudge(base, history, now);
}

/** The oldest signup the coach still looks at: 14 days back, or every early signup until 14 days after launch. */
export function coachSince(now: Date, launchStart: Date): Date {
  const window = new Date(now.getTime() - COACH_WINDOW_DAYS * DAY_MS);
  const earlyUntil = launchStart.getTime() + COACH_WINDOW_DAYS * DAY_MS;
  return now.getTime() < earlyUntil ? new Date(Math.min(window.getTime(), launchStart.getTime() - 120 * DAY_MS)) : window;
}

// ---------------------------------------------------------------------------------------------
// What the writer gets and returns, and the checks.

export type NudgeBrief = {
  step: NudgeStep;
  number: 1 | 2;
  firstName: string | null;
  storeName: string;
  productCount: number;
  voiceExamples: string[];
};

export type NudgeEmail = { subject: string; body: string };

export const nudgeEmailSchema = z.object({ subject: z.string().min(1).max(400), body: z.string().min(1).max(4_000) });

/** Numbers a nudge may contain: the base facts plus the call length and the timings it mentions. */
export function nudgeNumbers(brief: Pick<NudgeBrief, "productCount">): Set<number> {
  return new Set<number>([...BASE_NUMBERS, 15, 48, brief.productCount]);
}

/** The reason a nudge breaks a rule, or null. Same honesty rules as the posts (D-136), no links in the text. */
export function nudgeProblem(email: NudgeEmail, allowed: Set<number>): string | null {
  const subject = contentTextProblem(email.subject, NUDGE_LIMITS.subject, allowed, 5);
  if (subject) return `Subject ${subject}`;
  if (/https?:\/\/|www\./i.test(email.body)) return "Body contains a link (the button adds it)";
  const body = contentTextProblem(email.body, NUDGE_LIMITS.body, allowed, NUDGE_LIMITS.bodyMin);
  if (body) return `Body ${body}`;
  return null;
}

export function tidyNudge(email: NudgeEmail): NudgeEmail {
  return { subject: tidyText(email.subject).replace(/\n+/g, " "), body: tidyText(email.body) };
}

/** The founder's edit of a draft, checked again on the server. */
export const nudgeEditInput = z.object({
  nudgeId: z.uuid(),
  subject: z.string().trim().min(5, { error: "Write a subject." }).max(NUDGE_LIMITS.subject, { error: `Keep the subject under ${NUDGE_LIMITS.subject} characters.` }),
  body: z.string().trim().min(NUDGE_LIMITS.bodyMin, { error: "The email is too short." }).max(NUDGE_LIMITS.body, { error: `Keep the email under ${NUDGE_LIMITS.body} characters.` }),
});
export type NudgeEditInput = z.input<typeof nudgeEditInput>;
