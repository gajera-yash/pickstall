import Link from "next/link";

import { cn } from "@/lib/utils";

/** The "30 days / 90 days" links on the Analytics cards. Each card keeps its period in the URL. */
export function PeriodSwitch<T extends number>({ label, periods, current, hrefFor }: { label: string; periods: readonly T[]; current: T; hrefFor: (days: T) => string }) {
  return (
    <nav aria-label={label} className="flex rounded-md border border-line p-0.5">
      {periods.map((days) => (
        <Link
          key={days}
          href={hrefFor(days)}
          scroll={false}
          aria-current={days === current ? "page" : undefined}
          className={cn("rounded-sm px-3 py-1.5 text-sm font-semibold transition-colors duration-(--dur-fast)", days === current ? "bg-blue-soft text-ink" : "text-mute hover:text-ink")}
        >
          {days} days
        </Link>
      ))}
    </nav>
  );
}
