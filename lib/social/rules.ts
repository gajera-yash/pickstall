import { z } from "zod";

import { isRealDay } from "@/lib/finance/periods";
import { cleanText } from "@/lib/products/text";

// Social media tracker (D-156): the team's content calendar, post numbers and tasks, moved from the
// Excel tracker (docs/marketing/social-media-tracker.xlsx) into the admin. Pure and client-safe:
// the lists, the form rules and the numbers the Excel used to calculate with formulas.

export const SOCIAL_PLATFORMS = ["instagram", "facebook", "x", "youtube"] as const;
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];
export const SOCIAL_PLATFORM_LABELS: Record<SocialPlatform, string> = { instagram: "Instagram", facebook: "Facebook", x: "X", youtube: "YouTube" };
/** Hosts a posted link may point to, per platform. */
const PLATFORM_HOSTS: Record<SocialPlatform, readonly string[]> = {
  instagram: ["instagram.com"],
  facebook: ["facebook.com", "fb.com", "fb.watch"],
  x: ["x.com", "twitter.com"],
  youtube: ["youtube.com", "youtu.be"],
};

export const PLATFORM_STATUSES = ["not_started", "ready", "scheduled", "posted", "not_needed"] as const;
export type PlatformStatus = (typeof PLATFORM_STATUSES)[number];
export const PLATFORM_STATUS_LABELS: Record<PlatformStatus, string> = { not_started: "Not started", ready: "Ready", scheduled: "Scheduled", posted: "Posted", not_needed: "Not needed" };

export const CONTENT_TYPES = ["reel", "post", "carousel", "story", "short"] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];
export const CONTENT_TYPE_LABELS: Record<ContentType, string> = { reel: "Reel", post: "Post", carousel: "Carousel", story: "Story", short: "Short" };

export const SOCIAL_THEMES = ["Night Stall", "Stall Notes", "Chat POV", "Bold Poster", "Receipt", "Soft Glass", "Other"] as const;
export type SocialTheme = (typeof SOCIAL_THEMES)[number];

export const TASK_STATUSES = ["todo", "in_progress", "review", "done"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TASK_STATUS_LABELS: Record<TaskStatus, string> = { todo: "To do", in_progress: "In progress", review: "Waiting for review", done: "Done" };

export const TASK_PRIORITIES = ["high", "medium", "low"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];
export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = { high: "High", medium: "Medium", low: "Low" };

export const OVERALL_STATUSES = ["done", "late", "scheduled", "todo", "in_progress"] as const;
export type OverallStatus = (typeof OVERALL_STATUSES)[number];
export const OVERALL_STATUS_LABELS: Record<OverallStatus, string> = { done: "Done", late: "Late", scheduled: "Scheduled", todo: "To do", in_progress: "In progress" };

/** Who a post or task is for: the owner, or a staff user's id (D-155). */
export const OWNER_ASSIGNEE = "owner";

export const SOCIAL_LIMITS = { code: 12, title: 120, videoFile: 120, caption: 2200, captionX: 280, notes: 1000, task: 200, link: 500 } as const;

export type PlatformStatuses = Record<SocialPlatform, PlatformStatus>;
export type PlatformLinks = Record<SocialPlatform, string | null>;

// ---------------------------------------------------------------------------------------------
// The numbers the Excel calculated

/** The post's status from its platforms and date, exactly as the Excel's "Overall status" formula. */
export function overallStatus(post: { postDate: string; platforms: PlatformStatuses }, today: string): OverallStatus {
  const values = SOCIAL_PLATFORMS.map((platform) => post.platforms[platform]);
  const count = (...statuses: PlatformStatus[]) => values.filter((value) => statuses.includes(value)).length;
  if (count("posted", "not_needed") === values.length) return "done";
  if (post.postDate < today) return "late";
  if (count("scheduled", "posted", "not_needed") === values.length) return "scheduled";
  if (count("not_started") === values.length - count("not_needed")) return "todo";
  return "in_progress";
}

/** Whole days from `from` to `to` (YYYY-MM-DD). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** How late a task is: open past its due date, or done after it. Null when not late. */
export function taskDaysLate(task: { dueDate: string | null; status: TaskStatus; doneOn: string | null }, today: string): number | null {
  if (!task.dueDate) return null;
  if (task.status === "done") {
    const late = task.doneOn ? daysBetween(task.dueDate, task.doneOn) : 0;
    return late > 0 ? late : null;
  }
  const late = daysBetween(task.dueDate, today);
  return late > 0 ? late : null;
}

export type StatNumbers = { views: number; likes: number; comments: number; shares: number; saves: number; linkClicks: number; newFollowers: number };

/** (likes + comments + shares + saves) / views, as a fraction; null without views. */
export function engagementRate(stat: Pick<StatNumbers, "views" | "likes" | "comments" | "shares" | "saves">): number | null {
  return stat.views > 0 ? (stat.likes + stat.comments + stat.shares + stat.saves) / stat.views : null;
}

/** "Wed" for a YYYY-MM-DD day. */
export function weekdayOf(day: string): string {
  return new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
}

export type DashboardInput = {
  posts: { postDate: string; platforms: PlatformStatuses; assignee: string | null }[];
  stats: (StatNumbers & { platform: SocialPlatform })[];
  tasks: { assignee: string | null; status: TaskStatus }[];
  people: { id: string; name: string }[];
};

export type SocialDashboard = {
  posts: Record<OverallStatus, number> & { total: number; nextSevenDays: number };
  people: { id: string; name: string; assigned: number; done: number; late: number; openTasks: number }[];
  platforms: { platform: SocialPlatform; posted: number; scheduled: number; views: number; newFollowers: number; engagement: number | null }[];
};

/** The Dashboard tab, from the same rules as the Excel's dashboard formulas. */
export function socialDashboard(input: DashboardInput, today: string): SocialDashboard {
  const statusOf = input.posts.map((post) => ({ post, status: overallStatus(post, today) }));
  const posts = { total: input.posts.length, done: 0, late: 0, scheduled: 0, todo: 0, in_progress: 0, nextSevenDays: 0 };
  for (const { post, status } of statusOf) {
    posts[status] += 1;
    const ahead = daysBetween(today, post.postDate);
    if (ahead >= 0 && ahead < 7) posts.nextSevenDays += 1;
  }
  const people = input.people.map((person) => {
    const mine = statusOf.filter(({ post }) => post.assignee === person.id);
    return {
      ...person,
      assigned: mine.length,
      done: mine.filter(({ status }) => status === "done").length,
      late: mine.filter(({ status }) => status === "late").length,
      openTasks: input.tasks.filter((task) => task.assignee === person.id && task.status !== "done").length,
    };
  });
  const platforms = SOCIAL_PLATFORMS.map((platform) => {
    const rows = input.stats.filter((stat) => stat.platform === platform);
    const total = (key: keyof StatNumbers) => rows.reduce((sum, row) => sum + row[key], 0);
    return {
      platform,
      posted: input.posts.filter((post) => post.platforms[platform] === "posted").length,
      scheduled: input.posts.filter((post) => post.platforms[platform] === "scheduled").length,
      views: total("views"),
      newFollowers: total("newFollowers"),
      engagement: engagementRate({ views: total("views"), likes: total("likes"), comments: total("comments"), shares: total("shares"), saves: total("saves") }),
    };
  });
  return { posts, people, platforms };
}

// ---------------------------------------------------------------------------------------------
// Form rules

const text = (max: number, multiline = false) =>
  z
    .string()
    .max(max * 2)
    .transform((value) => cleanText(value, { multiline }).slice(0, max));
const day = z.string().refine(isRealDay, { error: "Pick a date." });
const optionalDay = z
  .string()
  .transform((value) => value.trim())
  .refine((value) => value === "" || isRealDay(value), { error: "Pick a date." })
  .transform((value) => value || null);
const time = z
  .string()
  .trim()
  .refine((value) => value === "" || /^([01]\d|2[0-3]):[0-5]\d$/.test(value), { error: "Use a time like 18:30." })
  .transform((value) => value || null);
const assignee = z
  .string()
  .trim()
  .max(64)
  .transform((value) => value || null);
const count = z.coerce.number({ error: "Enter a number." }).int({ error: "Use a whole number." }).min(0, { error: "Can't be below 0." }).max(1_000_000_000);

/** True when `url` is an https link on that platform's own site. */
export function isPlatformLink(platform: SocialPlatform, url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase().replace(/^(www|m|mobile)\./, "");
    return parsed.protocol === "https:" && PLATFORM_HOSTS[platform].some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
  } catch {
    return false;
  }
}

const linkFor = (platform: SocialPlatform) =>
  z
    .string()
    .trim()
    .max(SOCIAL_LIMITS.link)
    .refine((value) => value === "" || isPlatformLink(platform, value), { error: `Paste the https link from ${SOCIAL_PLATFORM_LABELS[platform]}.` })
    .transform((value) => value || null);

export const socialPostInput = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{1,12}$/, { error: "Use up to 12 letters, numbers or dashes, like R12." }),
  postDate: day,
  postTime: time,
  title: text(SOCIAL_LIMITS.title).pipe(z.string().min(1, { error: "Add a title." })),
  type: z.enum(CONTENT_TYPES),
  theme: z.enum(SOCIAL_THEMES),
  videoFile: text(SOCIAL_LIMITS.videoFile),
  assignee,
  prepareBy: optionalDay,
  platforms: z.object({ instagram: z.enum(PLATFORM_STATUSES), facebook: z.enum(PLATFORM_STATUSES), x: z.enum(PLATFORM_STATUSES), youtube: z.enum(PLATFORM_STATUSES) }),
  caption: text(SOCIAL_LIMITS.caption, true),
  captionX: text(SOCIAL_LIMITS.captionX, true),
  links: z.object({ instagram: linkFor("instagram"), facebook: linkFor("facebook"), x: linkFor("x"), youtube: linkFor("youtube") }),
  approved: z.boolean(),
  notes: text(SOCIAL_LIMITS.notes, true),
});
export type SocialPostValues = z.output<typeof socialPostInput>;
export type SocialPostForm = z.input<typeof socialPostInput>;

/** One platform's status (and optionally its posted link) from the post's detail view. */
export const socialPlatformInput = z
  .object({
    id: z.uuid(),
    platform: z.enum(SOCIAL_PLATFORMS),
    status: z.enum(PLATFORM_STATUSES),
    link: z.string().trim().max(SOCIAL_LIMITS.link).optional(),
  })
  .refine((value) => value.link === undefined || value.link === "" || isPlatformLink(value.platform, value.link), {
    path: ["link"],
    error: "Paste the https link from that platform.",
  })
  .transform((value) => ({ ...value, link: value.link === undefined ? undefined : value.link || null }));

export const socialStatInput = z.object({
  postId: z.uuid({ error: "Pick a post." }),
  platform: z.enum(SOCIAL_PLATFORMS),
  checkedOn: day,
  views: count,
  likes: count,
  comments: count,
  shares: count,
  saves: count,
  linkClicks: count,
  newFollowers: count,
  notes: text(SOCIAL_LIMITS.notes, true),
});
export type SocialStatValues = z.output<typeof socialStatInput>;

export const socialTaskInput = z.object({
  title: text(SOCIAL_LIMITS.task).pipe(z.string().min(1, { error: "Write the task." })),
  postId: z
    .string()
    .trim()
    .refine((value) => value === "" || z.uuid().safeParse(value).success, { error: "Pick a post." })
    .transform((value) => value || null),
  assignee,
  priority: z.enum(TASK_PRIORITIES),
  dueDate: optionalDay,
  status: z.enum(TASK_STATUSES),
  notes: text(SOCIAL_LIMITS.notes, true),
});
export type SocialTaskValues = z.output<typeof socialTaskInput>;
