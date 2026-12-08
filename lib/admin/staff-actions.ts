"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";

import { createAdminSession, ownerUsername } from "@/lib/admin/accounts";
import { requireAdmin, requireOwner } from "@/lib/admin/guard";
import { ADMIN_COOKIE } from "@/lib/admin/session";
import { changeOwnStaffPassword, createStaff, deleteStaff, setStaffActive, setStaffPassword, setStaffSections, staffAdminId } from "@/lib/admin/staff";
import { changeOwnPasswordInput, createStaffInput, updateStaffInput } from "@/lib/admin/staff-rules";
import { recordAudit, type AuditAction } from "@/lib/audit/log";
import { logger } from "@/lib/logger";
import { rateLimitKey, takeRateLimit } from "@/lib/rate-limit";
import { getClientIpHash } from "@/lib/request-ip";
import { err, fieldErrors, firstIssuePerField, ok, type Result } from "@/lib/result";

// Team actions (D-155). Making and changing staff users is for the owner only (requireOwner); a
// staff user may change only their own password. Each one: Zod-checked input, a rate limit, the
// change, an audit record (staff id and sections, never a password).

const PAGE = "/admin/team";
const FAILED = "Couldn't save. Try again.";
const NOT_FOUND = "That staff user no longer exists.";

const allowed = (adminId: string) => takeRateLimit(rateLimitKey("admin-team", adminId), 30, 10);
const ipHash = () => getClientIpHash().catch(() => null);

/** Makes a staff user with a username, a password and the sections they may open. */
export async function createStaffAction(raw: unknown): Promise<Result<{ id: string }>> {
  const owner = await requireOwner();
  const parsed = createStaffInput.safeParse(raw);
  if (!parsed.success) return fieldErrors(firstIssuePerField(parsed.error.issues));
  if (parsed.data.username.toLowerCase() === ownerUsername()?.trim().toLowerCase()) return err("That username is taken.", "username");
  if (!(await allowed(owner.id))) return err("Slow down a little, then try again.");
  try {
    const created = await createStaff(parsed.data, owner.id);
    if (created === "taken") return err("That username is taken.", "username");
    await recordAudit({ actorId: owner.id, action: "admin.staff_created", meta: { staffId: created.id, sections: created.sections.join(",") }, ipHash: await ipHash() });
    revalidatePath(PAGE);
    return ok({ id: created.id });
  } catch (error) {
    logger.error("admin.staff_create_failed", { name: error instanceof Error ? error.name : undefined });
    return err(FAILED);
  }
}

const AUDIT: Record<"sections" | "password" | "disable" | "enable" | "delete", AuditAction> = {
  sections: "admin.staff_updated",
  password: "admin.staff_password_reset",
  disable: "admin.staff_disabled",
  enable: "admin.staff_enabled",
  delete: "admin.staff_deleted",
};

/** Changes a staff user's sections or password, turns them off or on, or deletes them. */
export async function updateStaffAction(raw: unknown): Promise<Result<null>> {
  const owner = await requireOwner();
  const parsed = updateStaffInput.safeParse(raw);
  if (!parsed.success) return fieldErrors(firstIssuePerField(parsed.error.issues));
  if (!(await allowed(owner.id))) return err("Slow down a little, then try again.");
  const input = parsed.data;
  try {
    let found: boolean;
    const meta: Record<string, string> = { staffId: input.id };
    switch (input.action) {
      case "sections":
        found = await setStaffSections(input.id, input.sections);
        meta.sections = input.sections.join(",");
        break;
      case "password":
        found = (await setStaffPassword(input.id, input.password)) !== null;
        break;
      case "disable":
      case "enable":
        found = await setStaffActive(input.id, input.action === "enable");
        break;
      case "delete":
        found = await deleteStaff(input.id);
        break;
    }
    if (!found) return err(NOT_FOUND);
    await recordAudit({ actorId: owner.id, action: AUDIT[input.action], meta, ipHash: await ipHash() });
    revalidatePath(PAGE);
    return ok(null);
  } catch (error) {
    logger.error("admin.staff_update_failed", { name: error instanceof Error ? error.name : undefined });
    return err(FAILED);
  }
}

/**
 * A staff user changes their own password (the owner changes theirs in Vercel). Every other session
 * of theirs ends; this browser gets a new session so they stay signed in.
 */
export async function changeOwnPasswordAction(raw: unknown): Promise<Result<null>> {
  const admin = await requireAdmin();
  if (admin.role !== "staff") return err("Change the owner password in Vercel (ADMIN_PASSWORD).");
  const parsed = changeOwnPasswordInput.safeParse(raw);
  if (!parsed.success) return fieldErrors(firstIssuePerField(parsed.error.issues));
  if (!(await takeRateLimit(rateLimitKey("admin-own-password", admin.id), 5, 15))) return err("Too many tries. Wait 15 minutes, then try again.");
  const id = admin.id.slice("staff:".length);
  try {
    const changed = await changeOwnStaffPassword(id, parsed.data.current, parsed.data.next);
    if (changed === "wrong") return err("Your current password is wrong.", "current");
    if (changed === "missing") return err(NOT_FOUND);
    const hash = await ipHash();
    const session = await createAdminSession({ adminId: staffAdminId(id), credentials: changed.sessionVersion }, hash);
    const store = await cookies();
    store.set(ADMIN_COOKIE, session.token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", expires: session.expiresAt });
    await recordAudit({ actorId: admin.id, action: "admin.password_changed", ipHash: hash });
    return ok(null);
  } catch (error) {
    logger.error("admin.own_password_failed", { name: error instanceof Error ? error.name : undefined });
    return err(FAILED);
  }
}
