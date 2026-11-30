import { FOUNDING_MONTHS, TRIAL_DAYS } from "@/lib/config";
import type { FoundingStatus } from "@/lib/plans/access";
import { cn } from "@/lib/utils";

/**
 * Real-time scarcity bar for the limited founding creator offer (D-072). Reused on Pricing,
 * the Founding coupon section, and Signup. Uses DESIGN.md color tokens only.
 */
export function FoundingSpotsMeter({ status, tone = "surface" }: { status: FoundingStatus; tone?: "surface" | "yellow" }) {
  if (!status.isOpen) return null;
  const { claimed, total, remaining } = status;
  const urgency =
    remaining === 1
      ? "Final spot left!"
      : remaining <= 3
        ? `Almost gone — only ${remaining} of ${total} left`
        : `${remaining} of ${total} spots left`;

  const slots = Array.from({ length: total }, (_, index) => {
    if (index < claimed) return "claimed" as const;
    if (index === claimed) return "next" as const;
    return "open" as const;
  });

  return (
    <div className="flex flex-col gap-2" aria-label={`${remaining} of ${total} founding spots remaining`}>
      <div className="flex items-center justify-between gap-2 text-xs font-semibold">
        <span className="inline-flex items-center gap-1.5 text-ink">
          <span aria-hidden="true" className={cn("size-2 rounded-full", tone === "yellow" ? "bg-ink" : "bg-mint")} />
          {urgency}
        </span>
        <span className={cn("tabular-nums", tone === "yellow" ? "text-on-yellow" : "text-mute")}>
          {claimed}/{total} claimed
        </span>
      </div>
      <div aria-hidden="true" className="grid grid-cols-10 gap-1">
        {slots.map((slot, index) => (
          <span
            key={index}
            className={cn(
              "h-2 rounded-xs transition-colors duration-(--dur-base)",
              slot === "claimed" && "bg-ink",
              slot === "next" && (tone === "yellow" ? "animate-pulse border border-border-strong bg-surface" : "animate-pulse border border-border-strong bg-yellow"),
              slot === "open" && (tone === "yellow" ? "border border-border-strong bg-yellow-soft" : "border border-line bg-bg-subtle"),
            )}
          />
        ))}
      </div>
    </div>
  );
}

/** Shared signup offer banner showing either the live founding spot or the 1-month free trial. */
export function FoundingSignupNotice({ founding }: { founding: FoundingStatus }) {
  if (!founding.isOpen) {
    return (
      <p className="rounded-lg border border-line bg-blue-soft px-3.5 py-2.5 text-center text-sm font-medium text-ink">
        Includes a {TRIAL_DAYS}-day (1 month) free trial with all tools — no card needed.
      </p>
    );
  }
  const spotNumber = Math.min(founding.total, founding.claimed + 1);
  return (
    <div className="flex flex-col gap-2.5 rounded-lg border-2 border-border-strong bg-yellow-soft p-3.5 text-sm">
      <p className="font-semibold text-ink">
        Founding offer: Spot #{spotNumber} of {founding.total} gets {FOUNDING_MONTHS} months free
      </p>
      <FoundingSpotsMeter status={founding} tone="surface" />
    </div>
  );
}
