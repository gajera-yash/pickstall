import { beforeEach, describe, expect, it, vi } from "vitest";

// Social tracker data (D-156): importing the Excel twice adds nothing and never overwrites edits;
// a task remembers the day it was marked done.

type Doc = Record<string, unknown> & { _id: string };
const db = vi.hoisted(() => ({}) as Record<string, unknown>);
vi.mock("server-only", () => ({}));
vi.mock("mongodb", () => ({ MongoServerError: class extends Error {} }));
vi.mock("@/lib/db/collections", () => ({ collections: vi.fn(async () => db) }));
vi.mock("@/lib/admin/staff", () => ({ listStaff: vi.fn(async () => []) }));

import { importTracker, saveSocialTask, type TrackerSeed } from "@/lib/social/store";

const matches = (doc: Doc, filter: Record<string, unknown>) => Object.entries(filter).every(([key, value]) => doc[key] === value);
function fake() {
  const docs: Doc[] = [];
  return {
    docs,
    insertOne: vi.fn(async (doc: Doc) => (docs.push({ ...doc }), {})),
    findOne: vi.fn(async (filter: Record<string, unknown>) => docs.find((doc) => matches(doc, filter)) ?? null),
    countDocuments: vi.fn(async (filter: Record<string, unknown>) => docs.filter((doc) => matches(doc, filter)).length),
    find: vi.fn(() => ({ toArray: async () => docs })),
    updateOne: vi.fn(async (filter: Record<string, unknown>, update: { $set?: Record<string, unknown>; $setOnInsert?: Doc }, options?: { upsert?: boolean }) => {
      const doc = docs.find((item) => matches(item, filter));
      if (doc) {
        if (update.$set) Object.assign(doc, update.$set);
        return { matchedCount: 1, upsertedCount: 0 };
      }
      if (options?.upsert && update.$setOnInsert) {
        docs.push({ ...update.$setOnInsert });
        return { matchedCount: 0, upsertedCount: 1 };
      }
      return { matchedCount: 0, upsertedCount: 0 };
    }),
  };
}

let posts: ReturnType<typeof fake>;
let tasks: ReturnType<typeof fake>;
beforeEach(() => {
  posts = fake();
  tasks = fake();
  db.socialPosts = posts;
  db.socialTasks = tasks;
});

const seed: TrackerSeed = {
  posts: [
    {
      code: "R1",
      postDate: "2026-12-08",
      postTime: null,
      title: "Reel 1",
      type: "reel",
      theme: "Night Stall",
      videoFile: "",
      assignee: "owner",
      prepareBy: null,
      platforms: { instagram: "posted", facebook: "posted", x: "posted", youtube: "not_needed" },
      caption: "",
      captionX: "",
      links: { instagram: null, facebook: null, x: null, youtube: null },
      approved: true,
      notes: "",
    },
  ],
  tasks: [{ row: 6, title: "Fill in numbers", postCode: "R1", assignee: null, priority: "medium", dueDate: "2026-12-15", status: "todo", notes: "" }],
};

describe("Excel import (D-156)", () => {
  it("adds posts and tasks once, links tasks to posts, and keeps later edits", async () => {
    expect(await importTracker(seed, "admin:founder", "2026-12-09")).toEqual({ posts: 1, tasks: 1 });
    expect(tasks.docs[0]?.postId).toBe(posts.docs[0]?._id);
    (posts.docs[0] as Doc).title = "Edited in the admin";
    expect(await importTracker(seed, "admin:founder", "2026-12-09")).toEqual({ posts: 0, tasks: 0 });
    expect(posts.docs).toHaveLength(1);
    expect(posts.docs[0]?.title).toBe("Edited in the admin");
  });
});

describe("task done date (D-156)", () => {
  const values = { title: "Reply to comments", postId: null, assignee: null, priority: "high" as const, dueDate: "2026-12-08", notes: "" };

  it("is set when marked done, kept on later saves, and cleared when opened again", async () => {
    const id = await saveSocialTask(null, { ...values, status: "todo" }, "staff:1", "2026-12-09");
    expect(tasks.docs[0]?.doneOn).toBeNull();
    await saveSocialTask(id, { ...values, status: "done" }, "staff:1", "2026-12-10");
    expect(tasks.docs[0]?.doneOn).toBe("2026-12-10");
    await saveSocialTask(id, { ...values, status: "done", notes: "all replied" }, "staff:1", "2026-12-12");
    expect(tasks.docs[0]?.doneOn).toBe("2026-12-10");
    await saveSocialTask(id, { ...values, status: "in_progress" }, "staff:1", "2026-12-12");
    expect(tasks.docs[0]?.doneOn).toBeNull();
  });

  it("refuses a task for a post that doesn't exist", async () => {
    expect(await saveSocialTask(null, { ...values, postId: "11111111-1111-4111-8111-111111111111", status: "todo" }, "staff:1", "2026-12-09")).toBe("no_post");
  });
});
