"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireAdmin, requireOwner } from "@/lib/admin/guard";
import { recordAudit, type AuditAction } from "@/lib/audit/log";
import { indiaToday } from "@/lib/finance/periods";
import { logger } from "@/lib/logger";
import { rateLimitKey, takeRateLimit } from "@/lib/rate-limit";
import { getClientIpHash } from "@/lib/request-ip";
import { err, fieldErrors, firstIssuePerField, ok, type Result } from "@/lib/result";
import { socialPlatformInput, socialPostInput, socialStatInput, socialTaskInput } from "@/lib/social/rules";
import {
  createSocialPost,
  deleteSocialPost,
  deleteSocialStat,
  deleteSocialTask,
  importTracker,
  isKnownAssignee,
  saveSocialStat,
  saveSocialTask,
  setSocialPlatform,
  updateSocialPost,
  type TrackerSeed,
} from "@/lib/social/store";
import seed from "@/lib/social/tracker-seed.json";

// Social media tracker actions (D-156). Each one: requireAdmin("social") (staff need the Social
// section), Zod-checked input, a rate limit, the change, an audit record (ids only, never captions).
// The Excel import is for the owner only.

const PAGE = "/admin/social";
const FAILED = "Couldn't save. Try again.";
const SLOW = "Slow down a little, then try again.";
const id = z.uuid();
const optionalId = z.uuid().optional();

const allowed = (adminId: string) => takeRateLimit(rateLimitKey("admin-social", adminId), 120, 10);
const ipHash = () => getClientIpHash().catch(() => null);
async function audit(actorId: string, action: AuditAction, meta: Record<string, string>) {
  await recordAudit({ actorId, action, meta, ipHash: await ipHash() });
}
function failed(where: string, error: unknown): Result<never> {
  logger.error(`social.${where}_failed`, { name: error instanceof Error ? error.name : undefined });
  return err(FAILED);
}

/** Adds a post to the calendar, or changes one when `id` is given. */
export async function saveSocialPostAction(raw: unknown): Promise<Result<{ id: string }>> {
  const admin = await requireAdmin("social");
  const input = z.object({ id: optionalId, post: z.unknown() }).safeParse(raw);
  if (!input.success) return err("Check the form and try again.");
  const parsed = socialPostInput.safeParse(input.data.post);
  if (!parsed.success) return fieldErrors(firstIssuePerField(parsed.error.issues));
  if (!(await allowed(admin.id))) return err(SLOW);
  try {
    if (!(await isKnownAssignee(parsed.data.assignee))) return err("Pick someone from the team.", "assignee");
    const postId = input.data.id;
    if (postId) {
      const result = await updateSocialPost(postId, parsed.data);
      if (result === "taken") return err("Another post has this ID.", "code");
      if (result === "missing") return err("That post no longer exists.");
      await audit(admin.id, "admin.social_post_updated", { postId, code: parsed.data.code });
      revalidatePath(PAGE);
      return ok({ id: postId });
    }
    const created = await createSocialPost(parsed.data, admin.id);
    if (created === "taken") return err("Another post has this ID.", "code");
    await audit(admin.id, "admin.social_post_added", { postId: created, code: parsed.data.code });
    revalidatePath(PAGE);
    return ok({ id: created });
  } catch (error) {
    return failed("post_save", error);
  }
}

export async function deleteSocialPostAction(raw: unknown): Promise<Result<null>> {
  const admin = await requireAdmin("social");
  const input = z.object({ id }).safeParse(raw);
  if (!input.success) return err("That post no longer exists.");
  if (!(await allowed(admin.id))) return err(SLOW);
  try {
    if (!(await deleteSocialPost(input.data.id))) return err("That post no longer exists.");
    await audit(admin.id, "admin.social_post_deleted", { postId: input.data.id });
    revalidatePath(PAGE);
    return ok(null);
  } catch (error) {
    return failed("post_delete", error);
  }
}

/** Changes one platform's status (and its posted link, when sent) from the post's detail view. */
export async function setSocialPlatformAction(raw: unknown): Promise<Result<null>> {
  const admin = await requireAdmin("social");
  const parsed = socialPlatformInput.safeParse(raw);
  if (!parsed.success) return fieldErrors(firstIssuePerField(parsed.error.issues));
  if (!(await allowed(admin.id))) return err(SLOW);
  try {
    const { id: postId, platform, status, link } = parsed.data;
    if (!(await setSocialPlatform(postId, platform, status, link))) return err("That post no longer exists.");
    await audit(admin.id, "admin.social_post_updated", { postId, platform, status });
    // No revalidatePath: it would re-render the calendar while the detail dialog is open, and a post
    // that just became Done would leave the "Not done" list and close the dialog. The dialog
    // refreshes the page itself when it closes.
    return ok(null);
  } catch (error) {
    return failed("platform_save", error);
  }
}

/** Adds one row of post numbers, or changes one when `id` is given. */
export async function saveSocialStatAction(raw: unknown): Promise<Result<{ id: string }>> {
  const admin = await requireAdmin("social");
  const input = z.object({ id: optionalId, stat: z.unknown() }).safeParse(raw);
  if (!input.success) return err("Check the form and try again.");
  const parsed = socialStatInput.safeParse(input.data.stat);
  if (!parsed.success) return fieldErrors(firstIssuePerField(parsed.error.issues));
  if (!(await allowed(admin.id))) return err(SLOW);
  try {
    const saved = await saveSocialStat(input.data.id ?? null, parsed.data, admin.id);
    if (saved === "no_post") return err("Pick a post.", "postId");
    if (saved === "missing") return err("That row no longer exists.");
    await audit(admin.id, input.data.id ? "admin.social_stat_updated" : "admin.social_stat_added", { statId: saved, postId: parsed.data.postId, platform: parsed.data.platform });
    revalidatePath(PAGE);
    return ok({ id: saved });
  } catch (error) {
    return failed("stat_save", error);
  }
}

export async function deleteSocialStatAction(raw: unknown): Promise<Result<null>> {
  const admin = await requireAdmin("social");
  const input = z.object({ id }).safeParse(raw);
  if (!input.success) return err("That row no longer exists.");
  if (!(await allowed(admin.id))) return err(SLOW);
  try {
    if (!(await deleteSocialStat(input.data.id))) return err("That row no longer exists.");
    await audit(admin.id, "admin.social_stat_deleted", { statId: input.data.id });
    revalidatePath(PAGE);
    return ok(null);
  } catch (error) {
    return failed("stat_delete", error);
  }
}

/** Adds a team task, or changes one when `id` is given. */
export async function saveSocialTaskAction(raw: unknown): Promise<Result<{ id: string }>> {
  const admin = await requireAdmin("social");
  const input = z.object({ id: optionalId, task: z.unknown() }).safeParse(raw);
  if (!input.success) return err("Check the form and try again.");
  const parsed = socialTaskInput.safeParse(input.data.task);
  if (!parsed.success) return fieldErrors(firstIssuePerField(parsed.error.issues));
  if (!(await allowed(admin.id))) return err(SLOW);
  try {
    if (!(await isKnownAssignee(parsed.data.assignee))) return err("Pick someone from the team.", "assignee");
    const saved = await saveSocialTask(input.data.id ?? null, parsed.data, admin.id, indiaToday());
    if (saved === "no_post") return err("Pick a post.", "postId");
    if (saved === "missing") return err("That task no longer exists.");
    await audit(admin.id, input.data.id ? "admin.social_task_updated" : "admin.social_task_added", { taskId: saved, status: parsed.data.status });
    revalidatePath(PAGE);
    return ok({ id: saved });
  } catch (error) {
    return failed("task_save", error);
  }
}

export async function deleteSocialTaskAction(raw: unknown): Promise<Result<null>> {
  const admin = await requireAdmin("social");
  const input = z.object({ id }).safeParse(raw);
  if (!input.success) return err("That task no longer exists.");
  if (!(await allowed(admin.id))) return err(SLOW);
  try {
    if (!(await deleteSocialTask(input.data.id))) return err("That task no longer exists.");
    await audit(admin.id, "admin.social_task_deleted", { taskId: input.data.id });
    revalidatePath(PAGE);
    return ok(null);
  } catch (error) {
    return failed("task_delete", error);
  }
}

const seedTask = socialTaskInput.omit({ postId: true }).extend({ postCode: z.string().nullable(), row: z.number().int().min(1) });

/** The owner brings in the Excel tracker's posts and tasks once (safe to run again). */
export async function importTrackerAction(): Promise<Result<{ posts: number; tasks: number }>> {
  const owner = await requireOwner();
  if (!(await takeRateLimit(rateLimitKey("admin-social-import", owner.id), 5, 10))) return err(SLOW);
  const posts = z.array(socialPostInput).safeParse(seed.posts);
  const tasks = z.array(seedTask).safeParse(seed.tasks);
  if (!posts.success || !tasks.success) {
    logger.error("social.seed_invalid", {});
    return err("The tracker file has a problem. Nothing was imported.");
  }
  try {
    const result = await importTracker({ posts: posts.data, tasks: tasks.data } satisfies TrackerSeed, owner.id, indiaToday());
    await recordAudit({ actorId: owner.id, action: "admin.social_imported", meta: { posts: result.posts, tasks: result.tasks }, ipHash: await ipHash() });
    revalidatePath(PAGE);
    return ok(result);
  } catch (error) {
    return failed("import", error);
  }
}
