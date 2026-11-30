import { ArrowRight, Check, Clock, Sparkles, Tag } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

import { CARD_FEES_NOTE, PLANS, type PlanCard } from "@/components/landing/content";
import { FeeCalculator } from "@/components/landing/fee-calculator";
import { FoundingSpotsMeter } from "@/components/landing/founding-meter";
import { Container, SectionHeading } from "@/components/landing/ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { FOUNDING_MONTHS, PLANNED_PRICE_CENTS, TRIAL_DAYS } from "@/lib/config";
import { formatWholeDollars } from "@/lib/landing/demo";
import type { FoundingStatus } from "@/lib/plans/access";
import { getFoundingStatus } from "@/lib/plans/founding";
import { cn } from "@/lib/utils";

// Pricing (D-039, PRD F9): shows the founding offer while spots remain, and automatically hides it
// once all spots are claimed so every new creator starts on the 30-day (1 month) free trial.

function PlanItems({ items }: { items: PlanCard["items"] }) {
  return (
    <ul className="flex flex-col gap-3 text-sm">
      {items.map((item) => (
        <li key={item.text} className="flex items-start gap-2.5">
          {item.soon ? (
            <Clock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-mute" />
          ) : (
            <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-mint" />
          )}
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {item.text}
            {item.soon && <Badge variant="soon">Coming soon</Badge>}
          </span>
        </li>
      ))}
    </ul>
  );
}

function PaidPlan({ plan, featured = false }: { plan: PlanCard & { id: "starter" | "pro" }; featured?: boolean }) {
  return (
    <div
      className={cn(
        "relative flex flex-col gap-6 rounded-lg bg-surface p-6 sm:p-7",
        featured ? "border-2 border-border-strong shadow-hard-md" : "border border-line",
      )}
    >
      {featured && (
        <span className="absolute -top-3.5 left-6 inline-flex items-center gap-1.5 rounded-full border-2 border-border-strong bg-yellow px-3 py-0.5 text-xs font-semibold text-on-yellow">
          <Sparkles aria-hidden="true" className="size-3.5" />
          1 month free trial
        </span>
      )}
      <div className="flex flex-col gap-2">
        <h3 className="text-h3">{plan.name}</h3>
        <p className="text-sm text-mute">{plan.blurb}</p>
      </div>
      <p className="flex items-baseline gap-1.5">
        <span className="font-display text-display-l tabular-nums">{formatWholeDollars(PLANNED_PRICE_CENTS[plan.id])}</span>
        <span className="text-sm text-mute">per month</span>
      </p>
      <Button asChild variant={featured ? "default" : "secondary"} className="w-full">
        <Link href="/signup">
          Start your {TRIAL_DAYS}-day free trial
          {featured && <ArrowRight aria-hidden="true" />}
        </Link>
      </Button>
      <PlanItems items={plan.items} />
    </div>
  );
}

function FoundingPlan({ plan, founding }: { plan: PlanCard; founding: FoundingStatus }) {
  const spotNumber = Math.min(founding.total, founding.claimed + 1);
  return (
    <div className="relative order-first flex flex-col gap-6 rounded-lg border-2 border-border-strong bg-surface p-6 shadow-hard-md sm:p-7 lg:order-none lg:-my-4 lg:py-10 lg:shadow-hard-lg">
      <span className="absolute -top-3.5 left-6 inline-flex items-center gap-1.5 rounded-full border-2 border-border-strong bg-yellow px-3 py-0.5 text-xs font-semibold text-on-yellow tabular-nums">
        <Tag aria-hidden="true" className="size-3.5" />
        {founding.remaining === 1 ? "Final spot left!" : `${founding.remaining} of ${founding.total} spots left`}
      </span>
      <div className="flex flex-col gap-2">
        <h3 className="text-h3">{plan.name}</h3>
        <p className="text-sm text-mute">{plan.blurb}</p>
      </div>
      <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="font-display text-display-l tabular-nums">$0</span>
        <span className="text-sm text-mute">for {FOUNDING_MONTHS} months, then a flat plan</span>
      </p>
      <FoundingSpotsMeter status={founding} tone="surface" />
      <Button asChild className="w-full">
        <Link href="/signup">
          Claim founding spot #{spotNumber}
          <ArrowRight aria-hidden="true" />
        </Link>
      </Button>
      <PlanItems items={plan.items} />
    </div>
  );
}

async function PricingCardsLive() {
  const foundingStatus = await getFoundingStatus();
  const byId = (id: PlanCard["id"]) => PLANS.find((plan) => plan.id === id);
  const starter = byId("starter");
  const pro = byId("pro");
  const founding = byId("founding");

  if (!foundingStatus.isOpen) {
    return (
      <div className="flex flex-col gap-6">
        <p className="text-center text-sm font-medium text-mute">
          Every new store starts with a <span className="font-semibold text-ink">{TRIAL_DAYS}-day (1 month) free trial</span> with all tools unlocked — no card required.
        </p>
        <div className="mx-auto grid w-full max-w-4xl items-start gap-8 lg:grid-cols-2 lg:gap-6">
          {starter && <PaidPlan plan={{ ...starter, id: "starter" }} />}
          {pro && <PaidPlan plan={{ ...pro, id: "pro" }} featured />}
        </div>
      </div>
    );
  }

  return (
    <div className="grid items-start gap-8 lg:grid-cols-3 lg:items-center lg:gap-6">
      {starter && <PaidPlan plan={{ ...starter, id: "starter" }} />}
      {founding && <FoundingPlan plan={founding} founding={foundingStatus} />}
      {pro && <PaidPlan plan={{ ...pro, id: "pro" }} />}
    </div>
  );
}

export function Pricing() {
  return (
    <section id="pricing" aria-labelledby="pricing-title" className="scroll-mt-20 py-20 sm:py-28">
      <Container className="flex flex-col gap-14">
        <SectionHeading id="pricing-title" eyebrow="Pricing" icon={Tag} title="One flat plan." muted="0% of your sales." center>
          You pay a monthly plan, never a share of what you sell. {CARD_FEES_NOTE}
        </SectionHeading>

        <Suspense fallback={<Skeleton className="h-[30rem] w-full rounded-lg" />}>
          <PricingCardsLive />
        </Suspense>

        <div id="fees" className="grid scroll-mt-24 items-center gap-10 rounded-lg border border-line bg-bg-subtle p-5 sm:p-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-14 lg:p-12">
          <div className="flex flex-col gap-4">
            <h3 className="text-display text-balance">The more you sell, the more you keep.</h3>
            <p className="text-body-l text-mute text-pretty">
              Platforms that take a percentage grow their cut as you grow. Slide to your monthly sales and see what a per-sale fee would cost you over a
              year.
            </p>
            <p className="text-sm text-mute">{CARD_FEES_NOTE}</p>
          </div>
          <FeeCalculator />
        </div>
      </Container>
    </section>
  );
}
