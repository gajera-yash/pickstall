import Link from "next/link";

const TABS = [
  { href: "/admin/creators", label: "All creators" },
  { href: "/admin/creators/funnel", label: "Setup funnel" },
] as const;

/** The two views of Creators (D-162): the full list and where creators are stuck in setup. */
export function CreatorsTabs({ current }: { current: (typeof TABS)[number]["href"] }) {
  return (
    <nav aria-label="Creators views" className="flex gap-1 border-b border-line">
      {TABS.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={tab.href === current ? "page" : undefined}
          className={`-mb-px inline-flex min-h-11 items-center border-b-2 px-3 text-sm font-semibold ${tab.href === current ? "border-blue text-ink" : "border-transparent text-mute hover:text-ink"}`}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
