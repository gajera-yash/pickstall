import { LAUNCH_DATE } from "@/lib/config";

// The public launch (D-159). Pure: which phase the site is in on a given moment, counted in India
// dates, so the countdown changes at midnight India time.

const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export type LaunchPhase = { phase: "before"; daysLeft: number } | { phase: "today" } | { phase: "after" };

function istDayNumber(at: Date): number {
  return Math.floor((at.getTime() + IST_OFFSET_MS) / DAY_MS);
}

function dateDayNumber(day: string): number {
  return Math.floor(Date.parse(`${day}T00:00:00Z`) / DAY_MS);
}

/** Before the launch day (with the whole days left), on it, or after it. */
export function launchPhase(now: Date, launchDate: string = LAUNCH_DATE): LaunchPhase {
  const diff = dateDayNumber(launchDate) - istDayNumber(now);
  if (diff > 0) return { phase: "before", daysLeft: diff };
  if (diff === 0) return { phase: "today" };
  return { phase: "after" };
}

/** "1 January 2027" (long) or "1 Jan 2027" (short). */
export function launchDateLabel(style: "long" | "short" = "long", launchDate: string = LAUNCH_DATE): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: style, year: "numeric", timeZone: "UTC" }).format(new Date(`${launchDate}T00:00:00Z`));
}

/** "23 days to go", or "Launching tomorrow" on the last day. */
export function countdownText(daysLeft: number): string {
  return daysLeft === 1 ? "Launching tomorrow" : `${daysLeft} days to go`;
}

/** The signup page's launch note, or null once launch day has passed. */
export function signupLaunchNote(now: Date, launchDate: string = LAUNCH_DATE): string | null {
  const phase = launchPhase(now, launchDate);
  if (phase.phase === "before") return `Pickstall launches on ${launchDateLabel("long", launchDate)}. Set up your store now, and start selling on launch day.`;
  if (phase.phase === "today") return "Pickstall is live today. Set up your store and start selling.";
  return null;
}

/** The first moment of launch day: midnight India time (D-160). */
export function launchStart(launchDate: string = LAUNCH_DATE): Date {
  return new Date(Date.parse(`${launchDate}T00:00:00Z`) - IST_OFFSET_MS);
}

/** True before launch day starts in India (D-160). */
export function isPrelaunch(now: Date, launchDate: string = LAUNCH_DATE): boolean {
  return now.getTime() < launchStart(launchDate).getTime();
}

/**
 * When a new store's free time starts counting (D-160): now, or launch day for stores made before it,
 * so early creators get their whole trial or founding months to sell.
 */
export function freeTimeStart(now: Date, launchDate: string = LAUNCH_DATE): Date {
  const start = launchStart(launchDate);
  return now.getTime() < start.getTime() ? start : now;
}
