"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireAdmin } from "@/lib/admin/guard";
import { logger } from "@/lib/logger";
import { sendNudge, setCoachAutoSend, skipNudge, stopCoachForStore, updateNudge, writeDueNudges, type SendResult } from "@/lib/marketing/activation/coach";
import { nudgeEditInput } from "@/lib/marketing/activation/rules";
import { rateLimitKey, takeRateLimit } from "@/lib/rate-limit";
import { err, ok, type Result } from "@/lib/result";

// Activation coach actions (D-157). Each one: requireAdmin("growth"), Zod-checked input, a rate
// limit, the change.

const PATH = "/admin/growth/activation";
const SLOW_DOWN = "Slow down a little, then try again.";
const NOT_FOUND = "This email was not found.";
const actorOf = (admin: { username: string }) => `admin:${admin.username}`;
const nudgeInput = z.object({ nudgeId: z.uuid() });

const SEND_ERRORS: Record<Exclude<SendResult, { ok: true }>["reason"], string> = {
  not_found: NOT_FOUND,
  not_draft: "This email was already sent or skipped.",
  store_moved_on: "Not sent: the store was published, deleted or asked for no more tips. The draft is skipped.",
  no_email: "This creator's account has no email address.",
  sender_not_ready: "Emails can't go out yet: EMAIL_FROM must use a domain verified in Resend.",
  failed: "Resend refused the email. It stays a draft; try again later.",
};

/** Writes drafts for every store whose nudge is due now (nothing is sent from here). */
export async function writeDueNudgesAction(): Promise<Result<{ message: string }>> {
  const admin = await requireAdmin("growth");
  if (!(await takeRateLimit(rateLimitKey("admin-coach-write", admin.id), 10, 60))) return err("That's a lot of rewrites. Try again in a while.");
  try {
    const result = await writeDueNudges(new Date(), undefined, { send: false });
    revalidatePath(PATH);
    return ok({ message: result.drafted === 0 ? "No nudge is due right now." : `Wrote ${result.drafted} ${result.drafted === 1 ? "draft" : "drafts"}. Read each one, then send.` });
  } catch (error) {
    logger.error("marketing.coach_write_failed", { name: error instanceof Error ? error.name : undefined });
    return err("Couldn't write the drafts. Try again.");
  }
}

/** Saves an edited draft. */
export async function saveNudgeAction(raw: unknown): Promise<Result<{ message: string }>> {
  const admin = await requireAdmin("growth");
  const parsed = nudgeEditInput.safeParse(raw);
  if (!parsed.success) return err(parsed.error.issues[0]?.message ?? "Check the email and try again.");
  if (!(await takeRateLimit(rateLimitKey("admin-coach-edit", admin.id), 60, 10))) return err(SLOW_DOWN);
  try {
    if (!(await updateNudge(parsed.data.nudgeId, { subject: parsed.data.subject, body: parsed.data.body }))) return err("Only a draft can be edited.");
    revalidatePath(PATH);
    return ok({ message: "Saved." });
  } catch (error) {
    logger.error("marketing.coach_save_failed", { name: error instanceof Error ? error.name : undefined });
    return err("Couldn't save. Try again.");
  }
}

/** Sends one draft to the creator. */
export async function sendNudgeAction(raw: unknown): Promise<Result<{ message: string }>> {
  const admin = await requireAdmin("growth");
  const parsed = nudgeInput.safeParse(raw);
  if (!parsed.success) return err(NOT_FOUND);
  if (!(await takeRateLimit(rateLimitKey("admin-coach-send", admin.id), 60, 10))) return err(SLOW_DOWN);
  try {
    const result = await sendNudge(parsed.data.nudgeId, actorOf(admin));
    revalidatePath(PATH);
    return result.ok ? ok({ message: "Sent." }) : err(SEND_ERRORS[result.reason]);
  } catch (error) {
    logger.error("marketing.coach_send_failed", { name: error instanceof Error ? error.name : undefined });
    return err("Couldn't send. Try again.");
  }
}

/** Skips a draft (no second nudge follows). */
export async function skipNudgeAction(raw: unknown): Promise<Result<{ message: string }>> {
  const admin = await requireAdmin("growth");
  const parsed = nudgeInput.safeParse(raw);
  if (!parsed.success) return err(NOT_FOUND);
  if (!(await takeRateLimit(rateLimitKey("admin-coach-edit", admin.id), 60, 10))) return err(SLOW_DOWN);
  try {
    if (!(await skipNudge(parsed.data.nudgeId))) return err("Only a draft can be skipped.");
    revalidatePath(PATH);
    return ok({ message: "Skipped." });
  } catch (error) {
    logger.error("marketing.coach_skip_failed", { name: error instanceof Error ? error.name : undefined });
    return err("Couldn't save that. Try again.");
  }
}

/** Never nudge this store (for test stores, or a creator you are already helping). */
export async function stopStoreAction(raw: unknown): Promise<Result<{ message: string }>> {
  const admin = await requireAdmin("growth");
  const parsed = z.object({ storeId: z.string().min(1).max(100) }).safeParse(raw);
  if (!parsed.success) return err("This store was not found.");
  if (!(await takeRateLimit(rateLimitKey("admin-coach-edit", admin.id), 60, 10))) return err(SLOW_DOWN);
  try {
    if (!(await stopCoachForStore(parsed.data.storeId))) return err("This store already gets no nudges.");
    revalidatePath(PATH);
    return ok({ message: "No more nudges for this store." });
  } catch (error) {
    logger.error("marketing.coach_stop_failed", { name: error instanceof Error ? error.name : undefined });
    return err("Couldn't save that. Try again.");
  }
}

/** Turns auto-send on or off. */
export async function setAutoSendAction(raw: unknown): Promise<Result<{ message: string }>> {
  const admin = await requireAdmin("growth");
  const parsed = z.object({ on: z.boolean() }).safeParse(raw);
  if (!parsed.success) return err("Check the switch and try again.");
  if (!(await takeRateLimit(rateLimitKey("admin-coach-edit", admin.id), 60, 10))) return err(SLOW_DOWN);
  try {
    await setCoachAutoSend(parsed.data.on);
    revalidatePath(PATH);
    return ok({ message: parsed.data.on ? "Auto-send is on: due nudges go out at 10:00 India time." : "Auto-send is off: drafts wait for you." });
  } catch (error) {
    logger.error("marketing.coach_autosend_failed", { name: error instanceof Error ? error.name : undefined });
    return err("Couldn't save that. Try again.");
  }
}
