"use client";

import { Activity, BarChart3, Clapperboard, CreditCard, KeyRound, LifeBuoy, Mail, Megaphone, Menu, Package, ReceiptText, ScrollText, UserCog, Users, Wallet, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ADMIN_SECTION_LABELS, ADMIN_SECTION_PATHS, ADMIN_SECTIONS, type AdminSection } from "@/lib/admin/permissions";
import { cn } from "@/lib/utils";

const ICONS: Record<AdminSection, LucideIcon> = {
  overview: BarChart3,
  growth: Megaphone,
  social: Clapperboard,
  billing: CreditCard,
  finance: Wallet,
  creators: Users,
  orders: ReceiptText,
  products: Package,
  emails: Mail,
  support: LifeBuoy,
  audit: ScrollText,
  health: Activity,
};

/** What the signed-in admin may see in the menu (D-155): their sections, and Team for the owner. */
export type AdminNavAccess = { sections: readonly AdminSection[]; owner: boolean; badges?: Partial<Record<AdminSection, number>> };

function itemsFor(access: AdminNavAccess) {
  return [
    ...ADMIN_SECTIONS.filter((section) => access.sections.includes(section)).map((section) => ({ href: ADMIN_SECTION_PATHS[section], label: ADMIN_SECTION_LABELS[section], icon: ICONS[section], badge: access.badges?.[section] ?? 0 })),
    ...(access.owner ? [{ href: "/admin/team", label: "Team", icon: UserCog, badge: 0 }] : []),
    { href: "/admin/account", label: "Account", icon: KeyRound, badge: 0 },
  ];
}

/** The admin sections (D-104, D-116): a column in the sidebar. */
export function AdminNav({ access, onNavigate }: { access: AdminNavAccess; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Admin">
      <ul className="flex flex-col gap-1">
        {itemsFor(access).map(({ href, label, icon: Icon, badge }) => {
          const active = href === "/admin" ? pathname === "/admin" : pathname.startsWith(href);
          return (
            <li key={href}>
              <Link
                href={href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn("flex min-h-10 items-center gap-2.5 rounded-md px-3 text-sm font-medium transition-colors duration-(--dur-fast)", active ? "bg-blue-soft text-blue" : "text-mute hover:bg-bg-subtle hover:text-ink")}
              >
                <Icon aria-hidden="true" className="size-4" />
                {label}
                {badge > 0 && (
                  <span className="ml-auto rounded-full bg-blue px-2 py-0.5 text-xs font-semibold text-on-blue tabular-nums">
                    {badge}
                    <span className="sr-only"> waiting</span>
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Phones and tablets: a menu button that opens the same sections in a sheet. */
export function AdminMobileNav({ username, access, signOut }: { username: string; access: AdminNavAccess; signOut: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="ghost" size="icon" aria-label="Open the admin menu" onClick={() => setOpen(true)}>
        <Menu aria-hidden="true" className="size-5" />
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Admin</SheetTitle>
            <SheetDescription>Signed in as {username}</SheetDescription>
          </SheetHeader>
          <SheetBody>
            <AdminNav access={access} onNavigate={() => setOpen(false)} />
            <div className="border-t border-line pt-4">{signOut}</div>
          </SheetBody>
        </SheetContent>
      </Sheet>
    </>
  );
}
