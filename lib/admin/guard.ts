import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { findSessionAdmin } from "@/lib/admin/accounts";
import { canAccess, homePathFor, type AdminSection, type AdminUser } from "@/lib/admin/permissions";
import { ADMIN_COOKIE } from "@/lib/admin/session";

// Platform admin access (D-108, roles D-155): an admin session stored in MongoDB, from /admin/login.
// Without a live session every admin page sends the visitor to the sign-in page. Each page, export
// and action names its section: a staff user without that section is sent to a page they may open
// (actions and exports refuse). Managing staff is for the owner only.

export type { AdminUser };

/** The signed-in admin from the session cookie, or null. */
export async function currentAdmin(): Promise<AdminUser | null> {
  const store = await cookies();
  return findSessionAdmin(store.get(ADMIN_COOKIE)?.value);
}

/** The signed-in admin from the cookie, only when they may open `section` (for exports and routes). */
export async function currentAdminFor(section: AdminSection): Promise<AdminUser | null> {
  const admin = await currentAdmin();
  return admin && canAccess(admin, section) ? admin : null;
}

/**
 * The signed-in admin, or a redirect to the admin sign-in page. With a section, an admin who may not
 * open it is sent to their own start page instead.
 */
export async function requireAdmin(section?: AdminSection): Promise<AdminUser> {
  const admin = await currentAdmin();
  if (!admin) redirect("/admin/login");
  if (section && !canAccess(admin, section)) redirect(homePathFor(admin));
  return admin;
}

/** The owner (the env sign-in), or a redirect: staff go to their start page. */
export async function requireOwner(): Promise<AdminUser> {
  const admin = await requireAdmin();
  if (admin.role !== "owner") redirect(homePathFor(admin));
  return admin;
}
