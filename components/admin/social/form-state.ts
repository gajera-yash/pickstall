import type { ContentType, PlatformStatus, SocialPlatform, SocialTheme, TaskPriority, TaskStatus } from "@/lib/social/rules";

// Form values of the Social tabs (D-156), shared by the server page and the client dialogs.

export type PostFormState = {
  code: string;
  postDate: string;
  postTime: string;
  title: string;
  type: ContentType;
  theme: SocialTheme;
  videoFile: string;
  assignee: string;
  prepareBy: string;
  platforms: Record<SocialPlatform, PlatformStatus>;
  caption: string;
  captionX: string;
  links: Record<SocialPlatform, string>;
  approved: boolean;
  notes: string;
};

export function blankPost(today: string, nextCode: string): PostFormState {
  return {
    code: nextCode,
    postDate: today,
    postTime: "18:30",
    title: "",
    type: "reel",
    theme: "Night Stall",
    videoFile: "",
    assignee: "",
    prepareBy: "",
    platforms: { instagram: "not_started", facebook: "not_started", x: "not_started", youtube: "not_needed" },
    caption: "",
    captionX: "",
    links: { instagram: "", facebook: "", x: "", youtube: "" },
    approved: false,
    notes: "",
  };
}

export const STAT_NUMBERS = [
  ["views", "Views"],
  ["likes", "Likes"],
  ["comments", "Comments"],
  ["shares", "Shares"],
  ["saves", "Saves"],
  ["linkClicks", "Link clicks"],
  ["newFollowers", "New followers"],
] as const;
type NumberKey = (typeof STAT_NUMBERS)[number][0];

export type StatFormState = { postId: string; platform: SocialPlatform; checkedOn: string; notes: string } & Record<NumberKey, string>;

export function blankStat(today: string): StatFormState {
  return { postId: "", platform: "instagram", checkedOn: today, views: "", likes: "", comments: "", shares: "", saves: "", linkClicks: "", newFollowers: "", notes: "" };
}

export type TaskFormState = { title: string; postId: string; assignee: string; priority: TaskPriority; dueDate: string; status: TaskStatus; notes: string };

export function blankTask(): TaskFormState {
  return { title: "", postId: "", assignee: "", priority: "medium", dueDate: "", status: "todo", notes: "" };
}

