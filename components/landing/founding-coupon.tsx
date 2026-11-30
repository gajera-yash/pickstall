"use client";

import { ArrowRight, Scissors } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { FoundingSpotsMeter } from "@/components/landing/founding-meter";
import { Button } from "@/components/ui/button";
import { FOUNDING_MONTHS, FOUNDING_SPOTS } from "@/lib/config";
import { foundingStatusFrom, type FoundingStatus } from "@/lib/plans/access";

/**
 * The founding offer as a tear-off coupon. "Tear here" is a real button; the stub falls away and
 * the signup button is revealed. A plain signup link is always there for anyone who skips it.
 */
export function FoundingCoupon({ founding = foundingStatusFrom(0, FOUNDING_SPOTS) }: { founding?: FoundingStatus }) {
  const [torn, setTorn] = useState(false);
  const spotNumber = Math.min(founding.total, founding.claimed + 1);

  return (
    <div className="relative mx-auto w-full max-w-xl">
      <div className="flex flex-col overflow-hidden rounded-lg border-2 border-border-strong bg-yellow text-on-yellow shadow-hard-md sm:flex-row">
        <div className="flex flex-1 flex-col gap-3 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold">Founding creator spot #{spotNumber}</p>
            <span className="rounded-full border border-border-strong bg-surface px-2.5 py-0.5 text-xs font-semibold text-ink tabular-nums">
              {founding.remaining} {founding.remaining === 1 ? "spot" : "spots"} left
            </span>
          </div>
          <p className="font-display text-display">{FOUNDING_MONTHS} months free</p>
          <p className="text-sm font-medium">All Pro tools included. Personal setup with the founder.</p>
          <FoundingSpotsMeter status={founding} tone="yellow" />
        </div>
        <div className="relative flex flex-col items-center justify-center gap-2 border-t-2 border-dashed border-border-strong p-5 sm:w-44 sm:border-t-0 sm:border-l-2">
          <Scissors aria-hidden="true" className="absolute -top-3.5 left-6 size-6 -rotate-90 bg-yellow sm:top-6 sm:-left-3.5 sm:rotate-0" />
          {torn ? (
            <p className="animate-pop text-center text-sm font-semibold">Torn off. Spot #{spotNumber} is waiting.</p>
          ) : (
            <Button type="button" variant="secondary" onClick={() => setTorn(true)} className="border-2 border-border-strong">
              Tear here
            </Button>
          )}
        </div>
      </div>
      {torn && (
        <div aria-hidden="true" className="pointer-events-none absolute right-0 bottom-0 hidden h-full w-44 animate-tear rounded-r-lg border-2 border-border-strong bg-yellow sm:block" />
      )}
      <div aria-live="polite" className="mt-5 flex flex-col items-center gap-2">
        {torn ? (
          <Button asChild size="lg" className="animate-rise">
            <Link href="/signup">
              Claim founding spot #{spotNumber}
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        ) : (
          <Link href="/signup" className="text-sm font-semibold text-blue underline underline-offset-4 hover:text-blue-hover">
            Skip the scissors and claim spot #{spotNumber}
          </Link>
        )}
      </div>
    </div>
  );
}
