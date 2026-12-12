"use server";

import { revalidatePath } from "next/cache";

import { requireAdmin } from "@/lib/admin/guard";
import { recordAudit } from "@/lib/audit/log";
import { logger } from "@/lib/logger";
import { rateLimitKey, takeRateLimit } from "@/lib/rate-limit";
import { getClientIpHash } from "@/lib/request-ip";
import { err, fieldErrors, firstIssuePerField, ok, type Result } from "@/lib/result";
import { notifyCreatorReply } from "@/lib/support/notify";
import { teamReplyInput, threadStatusInput } from "@/lib/support/rules";
import { z } from "zod";
import { addTeamReply, setThreadStatus, teamInboxStamp, teamThreadStamp } from "@/lib/support/store";

// Team side of the help chat (D-163): requireAdmin("support"), Zod input, a rate limit, the change,
// an audit record (ids only, never the message text).

const SLOW = "Slow down a little, then try again.";
const allowed = (adminId: string) => takeRateLimit(rateLimitKey("admin-support", adminId), 120, 10);

export async function teamReplyAction(raw: unknown): Promise<Result<null>> {
  const admin = await requireAdmin("support");
  const parsed = teamReplyInput.safeParse(raw);
  if (!parsed.success) return fieldErrors(firstIssuePerField(parsed.error.issues));
  if (!(await allowed(admin.id))) return err(SLOW);
  try {
    const { threadId, body, close } = parsed.data;
    const thread = await addTeamReply(threadId, admin.id, body, close === true);
    if (!thread) return err("That chat no longer exists.");
    await recordAudit({ actorId: admin.id, action: "admin.support_replied", storeId: thread.storeId, meta: { threadId, closed: close ? "yes" : "no" }, ipHash: await getClientIpHash().catch(() => null) });
    await notifyCreatorReply({ id: threadId, storeId: thread.storeId, ownerId: thread.ownerId, subject: thread.subject }, thread.messageId, body);
    revalidatePath(`/admin/support/${threadId}`);
    revalidatePath("/admin/support");
    return ok(null);
  } catch (error) {
    logger.error("support.team_reply_failed", { name: error instanceof Error ? error.name : undefined });
    return err("Couldn't send. Try again.");
  }
}

export async function setThreadStatusAction(raw: unknown): Promise<Result<null>> {
  const admin = await requireAdmin("support");
  const parsed = threadStatusInput.safeParse(raw);
  if (!parsed.success) return err("Check the form and try again.");
  if (!(await allowed(admin.id))) return err(SLOW);
  try {
    if (!(await setThreadStatus(parsed.data.threadId, parsed.data.status))) return err("That chat no longer exists.");
    await recordAudit({ actorId: admin.id, action: "admin.support_status_changed", meta: { threadId: parsed.data.threadId, status: parsed.data.status }, ipHash: await getClientIpHash().catch(() => null) });
    revalidatePath(`/admin/support/${parsed.data.threadId}`);
    revalidatePath("/admin/support");
    return ok(null);
  } catch (error) {
    logger.error("support.status_failed", { name: error instanceof Error ? error.name : undefined });
    return err("Couldn't save. Try again.");
  }
}

/** "Anything new?" for the admin chat page (with a chat id) or the inbox (without): a cheap read. */
export async function teamPulseAction(raw: unknown): Promise<Result<{ stamp: string | null }>> {
  await requireAdmin("support");
  const parsed = z.object({ threadId: z.uuid().optional() }).safeParse(raw);
  if (!parsed.success) return err("Not found.");
  try {
    return ok({ stamp: parsed.data.threadId ? await teamThreadStamp(parsed.data.threadId) : await teamInboxStamp() });
  } catch (error) {
    logger.error("support.team_pulse_failed", { name: error instanceof Error ? error.name : undefined });
    return err("Couldn't check for new messages.");
  }
}
