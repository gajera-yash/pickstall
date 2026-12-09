import { beforeEach, describe, expect, it, vi } from "vitest";

// Social media tracker (D-156): the Excel's formulas as code, the form rules, the imported tracker
// file, and who may use the actions.

const guard = vi.hoisted(() => ({ requireAdmin: vi.fn(), requireOwner: vi.fn() }));
const store = vi.hoisted(() => ({
  createSocialPost: vi.fn(async () => "11111111-1111-4111-8111-111111111111"),
  updateSocialPost: vi.fn(async () => "ok"),
  deleteSocialPost: vi.fn(async () => true),
  saveSocialStat: vi.fn(async () => "22222222-2222-4222-8222-222222222222"),
  deleteSocialStat: vi.fn(async () => true),
  saveSocialTask: vi.fn(async () => "33333333-3333-4333-8333-333333333333"),
  deleteSocialTask: vi.fn(async () => true),
  importTracker: vi.fn(async () => ({ posts: 11, tasks: 4 })),
  isKnownAssignee: vi.fn(async () => true),
  setSocialPlatform: vi.fn(async () => true),
}));
const audit = vi.hoisted(() => ({ recordAudit: vi.fn(async () => undefined) }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/admin/guard", () => guard);
vi.mock("@/lib/social/store", () => store);
vi.mock("@/lib/audit/log", () => audit);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ rateLimitKey: (...parts: string[]) => parts.join(":"), takeRateLimit: vi.fn(async () => true) }));
vi.mock("@/lib/request-ip", () => ({ getClientIpHash: vi.fn(async () => "iphash") }));

import { deleteSocialPostAction, importTrackerAction, saveSocialPostAction, saveSocialTaskAction, setSocialPlatformAction } from "@/lib/social/actions";
import { engagementRate, isPlatformLink, overallStatus, socialDashboard, socialPostInput, socialTaskInput, taskDaysLate, weekdayOf, type PlatformStatuses } from "@/lib/social/rules";
import seed from "@/lib/social/tracker-seed.json";

const TODAY = "2026-12-09";
const platforms = (instagram: string, facebook: string, x: string, youtube: string) => ({ instagram, facebook, x, youtube }) as PlatformStatuses;

describe("overall status, as the Excel formula (D-156)", () => {
  it("is Done when every platform is posted or not needed, even if the date passed", () => {
    expect(overallStatus({ postDate: "2026-12-01", platforms: platforms("posted", "posted", "posted", "not_needed") }, TODAY)).toBe("done");
  });
  it("is Late when the date passed and it isn't done", () => {
    expect(overallStatus({ postDate: "2026-12-08", platforms: platforms("posted", "ready", "posted", "not_needed") }, TODAY)).toBe("late");
  });
  it("is Scheduled when every platform is scheduled, posted or not needed", () => {
    expect(overallStatus({ postDate: TODAY, platforms: platforms("scheduled", "posted", "scheduled", "not_needed") }, TODAY)).toBe("scheduled");
  });
  it("is To do when nothing has started, and In progress otherwise", () => {
    expect(overallStatus({ postDate: "2026-12-12", platforms: platforms("not_started", "not_started", "not_started", "not_needed") }, TODAY)).toBe("todo");
    expect(overallStatus({ postDate: "2026-12-12", platforms: platforms("ready", "not_started", "not_started", "not_needed") }, TODAY)).toBe("in_progress");
  });
});

describe("tracker numbers (D-156)", () => {
  it("counts days late for open and finished tasks", () => {
    expect(taskDaysLate({ dueDate: "2026-12-06", status: "todo", doneOn: null }, TODAY)).toBe(3);
    expect(taskDaysLate({ dueDate: "2026-12-10", status: "todo", doneOn: null }, TODAY)).toBeNull();
    expect(taskDaysLate({ dueDate: "2026-12-06", status: "done", doneOn: "2026-12-08" }, TODAY)).toBe(2);
    expect(taskDaysLate({ dueDate: "2026-12-06", status: "done", doneOn: "2026-12-05" }, TODAY)).toBeNull();
    expect(taskDaysLate({ dueDate: null, status: "todo", doneOn: null }, TODAY)).toBeNull();
  });

  it("works out engagement and weekdays", () => {
    expect(engagementRate({ views: 1000, likes: 50, comments: 10, shares: 5, saves: 15 })).toBeCloseTo(0.08);
    expect(engagementRate({ views: 0, likes: 5, comments: 0, shares: 0, saves: 0 })).toBeNull();
    expect(weekdayOf("2026-12-09")).toBe("Wed");
  });

  it("builds the dashboard per status, person and platform", () => {
    const board = socialDashboard(
      {
        posts: [
          { postDate: "2026-12-08", platforms: platforms("posted", "posted", "posted", "not_needed"), assignee: "owner" },
          { postDate: "2026-12-08", platforms: platforms("ready", "ready", "ready", "not_needed"), assignee: "s1" },
          { postDate: "2026-12-11", platforms: platforms("scheduled", "ready", "ready", "not_needed"), assignee: "s1" },
          { postDate: "2026-12-30", platforms: platforms("not_started", "not_started", "not_started", "not_needed"), assignee: null },
        ],
        stats: [
          { platform: "instagram", views: 1000, likes: 80, comments: 10, shares: 5, saves: 5, linkClicks: 3, newFollowers: 12 },
          { platform: "instagram", views: 500, likes: 20, comments: 0, shares: 0, saves: 0, linkClicks: 0, newFollowers: 3 },
        ],
        tasks: [
          { assignee: "s1", status: "todo" },
          { assignee: "s1", status: "done" },
        ],
        people: [
          { id: "owner", name: "Founder" },
          { id: "s1", name: "riya" },
        ],
      },
      TODAY,
    );
    expect(board.posts).toEqual({ total: 4, done: 1, late: 1, scheduled: 0, todo: 1, in_progress: 1, nextSevenDays: 1 });
    expect(board.people).toEqual([
      { id: "owner", name: "Founder", assigned: 1, done: 1, late: 0, openTasks: 0 },
      { id: "s1", name: "riya", assigned: 2, done: 0, late: 1, openTasks: 1 },
    ]);
    expect(board.platforms[0]).toMatchObject({ platform: "instagram", posted: 1, scheduled: 1, views: 1500, newFollowers: 15 });
    expect(board.platforms[0]?.engagement).toBeCloseTo(120 / 1500);
  });
});

describe("tracker forms (D-156)", () => {
  const post = {
    code: "r12",
    postDate: "2026-12-20",
    postTime: "18:30",
    title: "Reel 12: <b>Hi</b>",
    type: "reel",
    theme: "Receipt",
    videoFile: "reel-12.mp4",
    assignee: "",
    prepareBy: "",
    platforms: { instagram: "ready", facebook: "ready", x: "ready", youtube: "not_needed" },
    caption: "Caption",
    captionX: "Short",
    links: { instagram: "https://www.instagram.com/reel/abc/", facebook: "", x: "", youtube: "" },
    approved: false,
    notes: "",
  };

  it("cleans a good post", () => {
    expect(socialPostInput.parse(post)).toMatchObject({ code: "R12", title: "Reel 12: Hi", assignee: null, prepareBy: null, links: { instagram: "https://www.instagram.com/reel/abc/", facebook: null } });
  });

  it("refuses links to another site or without https, and a bad date and time", () => {
    expect(isPlatformLink("x", "https://twitter.com/pickstallstore/status/1")).toBe(true);
    expect(isPlatformLink("instagram", "http://instagram.com/p/1")).toBe(false);
    expect(isPlatformLink("instagram", "https://instagram.com.evil.example/p/1")).toBe(false);
    const parsed = socialPostInput.safeParse({ ...post, postDate: "2026-02-30", postTime: "25:00", links: { ...post.links, facebook: "https://example.com" } });
    expect(new Set(parsed.error?.issues.map((issue) => issue.path[0]))).toEqual(new Set(["postDate", "postTime", "links"]));
  });

  it("keeps every row of the Excel tracker file valid", () => {
    expect(seed.posts).toHaveLength(11);
    for (const row of seed.posts) expect(socialPostInput.safeParse(row).success).toBe(true);
    for (const task of seed.tasks) expect(socialTaskInput.safeParse({ ...task, postId: "" }).success).toBe(true);
  });
});

describe("tracker actions (D-156)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    guard.requireAdmin.mockResolvedValue({ id: "staff:1", username: "riya", role: "staff", sections: ["social"] });
  });

  it("need the Social section", async () => {
    guard.requireAdmin.mockRejectedValue(new Error("REDIRECT:/admin/orders"));
    await expect(deleteSocialPostAction({ id: "11111111-1111-4111-8111-111111111111" })).rejects.toThrow("REDIRECT");
    expect(guard.requireAdmin).toHaveBeenCalledWith("social");
    expect(store.deleteSocialPost).not.toHaveBeenCalled();
  });

  it("save a post, say when the ID is taken, and never log the caption", async () => {
    const post = seed.posts[0];
    expect(await saveSocialPostAction({ post })).toMatchObject({ ok: true });
    expect(JSON.stringify(audit.recordAudit.mock.calls)).not.toContain(post?.caption.slice(0, 20));
    store.createSocialPost.mockResolvedValueOnce("taken");
    expect(await saveSocialPostAction({ post })).toMatchObject({ ok: false, field: "code" });
  });

  it("refuse someone who isn't on the team", async () => {
    store.isKnownAssignee.mockResolvedValueOnce(false);
    expect(await saveSocialTaskAction({ task: { title: "Reply to comments", postId: "", assignee: "nobody", priority: "high", dueDate: "", status: "todo", notes: "" } })).toMatchObject({ ok: false, field: "assignee" });
    expect(store.saveSocialTask).not.toHaveBeenCalled();
  });

  it("let only the owner import the Excel tracker", async () => {
    guard.requireOwner.mockRejectedValueOnce(new Error("REDIRECT:/admin/social"));
    await expect(importTrackerAction()).rejects.toThrow("REDIRECT");
    guard.requireOwner.mockResolvedValue({ id: "admin:founder", username: "founder", role: "owner", sections: [] });
    expect(await importTrackerAction()).toEqual({ ok: true, data: { posts: 11, tasks: 4 } });
    expect(store.importTracker).toHaveBeenCalledWith(expect.objectContaining({ posts: expect.any(Array), tasks: expect.any(Array) }), "admin:founder", expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
  });

  it("change one platform's status from the detail view, with or without a link", async () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect(await setSocialPlatformAction({ id, platform: "instagram", status: "posted" })).toEqual({ ok: true, data: null });
    expect(store.setSocialPlatform).toHaveBeenLastCalledWith(id, "instagram", "posted", undefined);
    expect(await setSocialPlatformAction({ id, platform: "x", status: "posted", link: "https://x.com/pickstallstore/status/1" })).toMatchObject({ ok: true });
    expect(store.setSocialPlatform).toHaveBeenLastCalledWith(id, "x", "posted", "https://x.com/pickstallstore/status/1");
    expect(await setSocialPlatformAction({ id, platform: "x", status: "posted", link: "" })).toMatchObject({ ok: true });
    expect(store.setSocialPlatform).toHaveBeenLastCalledWith(id, "x", "posted", null);
    expect(await setSocialPlatformAction({ id, platform: "x", status: "posted", link: "https://instagram.com/p/1" })).toMatchObject({ ok: false, field: "link" });
    expect(await setSocialPlatformAction({ id, platform: "tiktok", status: "posted" })).toMatchObject({ ok: false });
    expect(store.setSocialPlatform).toHaveBeenCalledTimes(3);
  });
});
