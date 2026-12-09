import "server-only";

import { randomUUID } from "node:crypto";

import { MongoServerError } from "mongodb";

import { listStaff } from "@/lib/admin/staff";
import { collections, type SocialPostDoc, type SocialStatDoc, type SocialTaskDoc } from "@/lib/db/collections";
import { OWNER_ASSIGNEE, type PlatformStatus, type SocialPlatform, type SocialPostValues, type SocialStatValues, type SocialTaskValues } from "@/lib/social/rules";

// Social media tracker data (D-156). Platform-wide admin data: every caller checks
// requireAdmin("social") first (lib/social/actions.ts and /admin/social). Nothing here is shown to
// creators or buyers.

const LIST_LIMIT = 1000;
const isDuplicate = (error: unknown) => error instanceof MongoServerError && error.code === 11000;

export type SocialPerson = { id: string; name: string };

/** Who posts and tasks can be given to: the owner, then the active staff users. */
export async function socialPeople(ownerName: string): Promise<SocialPerson[]> {
  const staff = await listStaff();
  return [{ id: OWNER_ASSIGNEE, name: `${ownerName} (owner)` }, ...staff.filter((user) => user.active).map((user) => ({ id: user.id, name: user.username }))];
}

/** True when `assignee` is empty, the owner, or a staff user that exists. */
export async function isKnownAssignee(assignee: string | null): Promise<boolean> {
  if (assignee === null || assignee === OWNER_ASSIGNEE) return true;
  const { adminUsers } = await collections();
  return (await adminUsers.countDocuments({ _id: assignee }, { limit: 1 })) === 1;
}

// ---------------------------------------------------------------------------------------------
// Posts

export async function listSocialPosts(): Promise<SocialPostDoc[]> {
  const { socialPosts } = await collections();
  return socialPosts.find({}).sort({ postDate: 1, postTime: 1, code: 1 }).limit(LIST_LIMIT).toArray();
}

export async function createSocialPost(values: SocialPostValues, by: string, now: Date = new Date()): Promise<string | "taken"> {
  const { socialPosts } = await collections();
  const id = randomUUID();
  try {
    await socialPosts.insertOne({ _id: id, ...values, createdBy: by, createdAt: now, updatedAt: now });
  } catch (error) {
    if (isDuplicate(error)) return "taken";
    throw error;
  }
  return id;
}

/** "missing" when the post no longer exists, "taken" when another post has the code. */
export async function updateSocialPost(id: string, values: SocialPostValues, now: Date = new Date()): Promise<"ok" | "missing" | "taken"> {
  const { socialPosts } = await collections();
  try {
    const result = await socialPosts.updateOne({ _id: id }, { $set: { ...values, updatedAt: now } });
    return result.matchedCount === 1 ? "ok" : "missing";
  } catch (error) {
    if (isDuplicate(error)) return "taken";
    throw error;
  }
}

/**
 * Changes one platform of a post from the post's detail view: its status, and its posted link when
 * `link` is given (null clears it). False when the post no longer exists.
 */
export async function setSocialPlatform(id: string, platform: SocialPlatform, status: PlatformStatus, link: string | null | undefined, now: Date = new Date()): Promise<boolean> {
  const { socialPosts } = await collections();
  const set: Record<string, unknown> = { [`platforms.${platform}`]: status, updatedAt: now };
  if (link !== undefined) set[`links.${platform}`] = link;
  const result = await socialPosts.updateOne({ _id: id }, { $set: set });
  return result.matchedCount === 1;
}

/** Deletes a post and its numbers; its tasks stay, without the link to it. */
export async function deleteSocialPost(id: string): Promise<boolean> {
  const { socialPosts, socialStats, socialTasks } = await collections();
  const result = await socialPosts.deleteOne({ _id: id });
  if (result.deletedCount !== 1) return false;
  await socialStats.deleteMany({ postId: id });
  await socialTasks.updateMany({ postId: id }, { $set: { postId: null } });
  return true;
}

async function postExists(id: string): Promise<boolean> {
  const { socialPosts } = await collections();
  return (await socialPosts.countDocuments({ _id: id }, { limit: 1 })) === 1;
}

// ---------------------------------------------------------------------------------------------
// Performance numbers

export async function listSocialStats(): Promise<SocialStatDoc[]> {
  const { socialStats } = await collections();
  return socialStats.find({}).sort({ checkedOn: -1, createdAt: -1 }).limit(LIST_LIMIT).toArray();
}

export async function saveSocialStat(id: string | null, values: SocialStatValues, by: string, now: Date = new Date()): Promise<string | "missing" | "no_post"> {
  if (!(await postExists(values.postId))) return "no_post";
  const { socialStats } = await collections();
  if (id) {
    const result = await socialStats.updateOne({ _id: id }, { $set: { ...values, updatedAt: now } });
    return result.matchedCount === 1 ? id : "missing";
  }
  const newId = randomUUID();
  await socialStats.insertOne({ _id: newId, ...values, createdBy: by, createdAt: now, updatedAt: now });
  return newId;
}

export async function deleteSocialStat(id: string): Promise<boolean> {
  const { socialStats } = await collections();
  return (await socialStats.deleteOne({ _id: id })).deletedCount === 1;
}

// ---------------------------------------------------------------------------------------------
// Tasks

export async function listSocialTasks(): Promise<SocialTaskDoc[]> {
  const { socialTasks } = await collections();
  return socialTasks.find({}).sort({ dueDate: 1, createdAt: 1 }).limit(LIST_LIMIT).toArray();
}

/**
 * Adds or changes a task. Marking it done remembers today as `doneOn`; opening it again clears it.
 */
export async function saveSocialTask(id: string | null, values: SocialTaskValues, by: string, today: string, now: Date = new Date()): Promise<string | "missing" | "no_post"> {
  if (values.postId && !(await postExists(values.postId))) return "no_post";
  const { socialTasks } = await collections();
  if (id) {
    const current = await socialTasks.findOne({ _id: id }, { projection: { status: 1, doneOn: 1 } });
    if (!current) return "missing";
    const doneOn = values.status === "done" ? (current.status === "done" ? current.doneOn : today) : null;
    const result = await socialTasks.updateOne({ _id: id }, { $set: { ...values, doneOn, updatedAt: now } });
    return result.matchedCount === 1 ? id : "missing";
  }
  const newId = randomUUID();
  await socialTasks.insertOne({ _id: newId, ...values, doneOn: values.status === "done" ? today : null, createdBy: by, createdAt: now, updatedAt: now });
  return newId;
}

export async function deleteSocialTask(id: string): Promise<boolean> {
  const { socialTasks } = await collections();
  return (await socialTasks.deleteOne({ _id: id })).deletedCount === 1;
}

// ---------------------------------------------------------------------------------------------
// One-time import from the Excel tracker

export type TrackerSeed = {
  posts: SocialPostValues[];
  tasks: (Omit<SocialTaskValues, "postId"> & { postCode: string | null; row: number })[];
};

/**
 * Brings the Excel tracker's posts and tasks in. A post whose code exists, or a task already
 * imported, is left as it is (edits made in the admin are never overwritten), so it is safe to run
 * again.
 */
export async function importTracker(seed: TrackerSeed, by: string, today: string, now: Date = new Date()): Promise<{ posts: number; tasks: number }> {
  const { socialPosts, socialTasks } = await collections();
  let posts = 0;
  for (const post of seed.posts) {
    const result = await socialPosts.updateOne({ code: post.code }, { $setOnInsert: { _id: randomUUID(), ...post, createdBy: by, createdAt: now, updatedAt: now } }, { upsert: true });
    posts += result.upsertedCount;
  }
  const codes = new Map((await socialPosts.find({}, { projection: { code: 1 } }).toArray()).map((post) => [post.code, post._id]));
  let tasks = 0;
  for (const { postCode, row, ...task } of seed.tasks) {
    const importKey = `excel:${row}`;
    const doc: SocialTaskDoc = {
      _id: randomUUID(),
      ...task,
      postId: postCode ? (codes.get(postCode) ?? null) : null,
      doneOn: task.status === "done" ? today : null,
      importKey,
      createdBy: by,
      createdAt: now,
      updatedAt: now,
    };
    const result = await socialTasks.updateOne({ importKey }, { $setOnInsert: doc }, { upsert: true });
    tasks += result.upsertedCount;
  }
  return { posts, tasks };
}
