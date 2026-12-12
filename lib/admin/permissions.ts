// Admin roles (D-155). The owner (the env sign-in, D-109) can open every admin section and is the
// only one who manages staff. A staff user opens only the sections the owner ticked for them.
// Pure and client-safe: the menu, the guards and the Team form share these lists.

export const ADMIN_SECTIONS = ["overview", "growth", "social", "billing", "finance", "creators", "orders", "products", "emails", "support", "audit", "health"] as const;
export type AdminSection = (typeof ADMIN_SECTIONS)[number];

export const ADMIN_SECTION_LABELS: Record<AdminSection, string> = {
  overview: "Overview",
  growth: "Growth",
  social: "Social",
  billing: "Billing",
  finance: "Finance",
  creators: "Creators",
  orders: "Orders",
  products: "Products",
  emails: "Emails",
  support: "Support",
  audit: "Audit log",
  health: "Health",
};

export const ADMIN_SECTION_PATHS: Record<AdminSection, string> = {
  overview: "/admin",
  growth: "/admin/growth",
  social: "/admin/social",
  billing: "/admin/billing",
  finance: "/admin/finance",
  creators: "/admin/creators",
  orders: "/admin/orders",
  products: "/admin/products",
  emails: "/admin/emails",
  support: "/admin/support",
  audit: "/admin/audit",
  health: "/admin/health",
};

export type AdminRole = "owner" | "staff";

/** Who is signed in to the admin: the owner, or a staff user with their sections. */
export type AdminUser = { id: string; username: string; role: AdminRole; sections: readonly AdminSection[] };

export function isAdminSection(value: unknown): value is AdminSection {
  return typeof value === "string" && (ADMIN_SECTIONS as readonly string[]).includes(value);
}

/** True when this admin may open the section (the owner always may). */
export function canAccess(admin: Pick<AdminUser, "role" | "sections">, section: AdminSection): boolean {
  return admin.role === "owner" || admin.sections.includes(section);
}

/** Known sections only, once each, in menu order. */
export function cleanSections(values: readonly unknown[]): AdminSection[] {
  return ADMIN_SECTIONS.filter((section) => values.includes(section));
}

/** Where this admin lands after sign-in: Overview, or their first section, or their Account page. */
export function homePathFor(admin: Pick<AdminUser, "role" | "sections">): string {
  const first = ADMIN_SECTIONS.find((section) => canAccess(admin, section));
  return first ? ADMIN_SECTION_PATHS[first] : "/admin/account";
}
