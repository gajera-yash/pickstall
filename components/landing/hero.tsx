import { ArrowRight, BadgeCheck, CreditCard, Lock, Rocket, Wallet } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

import { CARD_FEES_NOTE, STAN } from "@/components/landing/content";
import { StallDemo } from "@/components/landing/stall-demo";
import { Container } from "@/components/landing/ui";
import { Button } from "@/components/ui/button";
import { FOUNDING_MONTHS, PLANNED_PRICE_CENTS, TRIAL_DAYS } from "@/lib/config";
import { formatWholeDollars, yearlySavingsCents } from "@/lib/landing/demo";
import { countdownText, launchDateLabel, launchPhase, type LaunchPhase } from "@/lib/landing/launch";
import { CLOSED_FOUNDING_STATUS, type FoundingStatus } from "@/lib/plans/access";
import { getFoundingStatus } from "@/lib/plans/founding";
import { cn } from "@/lib/utils";

// Announcement bar, hero and the proof strip (D-039). The hero entrance is CSS (animate-rise with
// staggered delays), so it plays without waiting for JavaScript and is off under reduced motion.
// Founding spot counts stream via Suspense so the static shell renders immediately.

/** The launch line of the bar (D-159): the date and countdown, the founding offer when spots are open. */
function LaunchBarLine({ launch, founding }: { launch: Exclude<LaunchPhase, { phase: "after" }>; founding: FoundingStatus }) {
  return (
    <>
      <span className="inline-flex items-center gap-2">
        <Rocket aria-hidden="true" className="size-4 shrink-0" />
        <span>
          {launch.phase === "before" ? (
            <>
              Launching {launchDateLabel("long")} <span aria-hidden="true">·</span>{" "}
              <span className="underline decoration-2 underline-offset-4">{countdownText(launch.daysLeft)}</span>
            </>
          ) : (
            <>We&apos;re live! Pickstall launched today</>
          )}
          {founding.isOpen && (
            <span className="hidden sm:inline">
              {" "}
              <span aria-hidden="true">·</span> Founding offer: {FOUNDING_MONTHS} months free, {founding.remaining === 1 ? "final spot left" : `${founding.remaining} spots left`}
            </span>
          )}
        </span>
      </span>
      <Link href="/signup" className="inline-flex items-center gap-1 rounded-full bg-ink px-2.5 py-0.5 text-xs text-surface hover:opacity-90">
        {launch.phase === "before" ? "Set up free now" : "Claim your stall"}
        <ArrowRight aria-hidden="true" className="size-3.5" />
      </Link>
    </>
  );
}

function AnnouncementBarView({ founding, launch = { phase: "after" } }: { founding: FoundingStatus; launch?: LaunchPhase }) {
  return (
    <div className="border-b-2 border-border-strong bg-yellow text-on-yellow">
      <Container className="flex min-h-10 flex-wrap items-center justify-center gap-x-3 gap-y-1 py-2 text-center text-sm font-semibold">
        {launch.phase !== "after" ? (
          <LaunchBarLine launch={launch} founding={founding} />
        ) : founding.isOpen ? (
          <>
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="size-2 shrink-0 animate-pulse rounded-full bg-ink" />
              {/* One text block, so the count wraps with the sentence instead of into its own column. */}
              <span>
                Founding offer: {FOUNDING_MONTHS} months free for new creators,{" "}
                <span className="underline decoration-2 underline-offset-4">
                  {founding.remaining === 1 ? "final spot left!" : `${founding.remaining} spots left`}
                </span>
              </span>
            </span>
            <Link href="/signup" className="inline-flex items-center gap-1 rounded-full bg-ink px-2.5 py-0.5 text-xs text-surface hover:opacity-90">
              Claim a spot
              <ArrowRight aria-hidden="true" className="size-3.5" />
            </Link>
          </>
        ) : (
          <>
            <span>
              {STAN.name} Pro is {formatWholeDollars(STAN.creatorProCents)}/mo. Ours is {formatWholeDollars(PLANNED_PRICE_CENTS.pro)}.
              <span className="hidden sm:inline"> Start with {TRIAL_DAYS} days free, no card needed.</span>
            </span>
            <a href="#compare" className="inline-flex items-center gap-1 underline underline-offset-4">
              Compare
              <ArrowRight aria-hidden="true" className="size-4" />
            </a>
          </>
        )}
      </Container>
    </div>
  );
}

async function AnnouncementBarLive() {
  // getFoundingStatus waits for the request, so the date below is today, not the build day.
  const founding = await getFoundingStatus();
  return <AnnouncementBarView founding={founding} launch={launchPhase(new Date())} />;
}

export function AnnouncementBar() {
  return (
    <Suspense fallback={<AnnouncementBarView founding={CLOSED_FOUNDING_STATUS} />}>
      <AnnouncementBarLive />
    </Suspense>
  );
}

function HeroPillView({ founding, launch = { phase: "after" } }: { founding: FoundingStatus; launch?: LaunchPhase }) {
  if (launch.phase !== "after") {
    return (
      <Link
        href="/signup"
        className="group inline-flex animate-rise items-center gap-2 rounded-full border-2 border-border-strong bg-surface py-1 pr-3 pl-1 text-sm font-semibold shadow-hard-sm transition-colors duration-(--dur-fast) hover:bg-yellow-soft"
      >
        <span className="inline-flex items-center gap-1.5 rounded-full bg-blue px-2.5 py-0.5 text-xs whitespace-nowrap text-on-blue">
          <Rocket aria-hidden="true" className="size-3.5" />
          {launch.phase === "before" ? `Launching ${launchDateLabel("short")}` : "We're live"}
        </span>
        <span className="sm:hidden">{launch.phase === "before" ? "Set up free now" : "Open your stall today"}</span>
        <span className="hidden sm:inline">{launch.phase === "before" ? "Set up your store free now, start selling on launch day" : "Pickstall is live: open your stall today"}</span>
        <ArrowRight aria-hidden="true" className="size-4 text-mute transition-transform duration-(--dur-fast) group-hover:translate-x-0.5" />
      </Link>
    );
  }
  if (!founding.isOpen) {
    return (
      <a
        href="#pricing"
        className="group inline-flex animate-rise items-center gap-2 rounded-full border border-line bg-surface py-1 pr-3 pl-1 text-sm font-semibold transition-colors duration-(--dur-fast) hover:border-input"
      >
        <span className="rounded-full bg-blue-soft px-2.5 py-0.5 text-xs whitespace-nowrap text-blue">1 month free</span>
        <span>{TRIAL_DAYS}-day free trial on every new store</span>
        <ArrowRight aria-hidden="true" className="size-4 text-mute transition-transform duration-(--dur-fast) group-hover:translate-x-0.5" />
      </a>
    );
  }
  return (
    <a
      href="#pricing"
      className="group inline-flex animate-rise items-center gap-2 rounded-full border-2 border-border-strong bg-surface py-1 pr-3 pl-1 text-sm font-semibold shadow-hard-sm transition-colors duration-(--dur-fast) hover:bg-yellow-soft"
    >
      <span className="inline-flex items-center gap-1.5 rounded-full bg-yellow px-2.5 py-0.5 text-xs whitespace-nowrap text-on-yellow tabular-nums">
        <span aria-hidden="true" className="size-1.5 animate-pulse rounded-full bg-ink" />
        {founding.remaining}/{founding.total} spots left
      </span>
      <span className="sm:hidden">{FOUNDING_MONTHS} months free</span>
      <span className="hidden sm:inline">
        {founding.remaining === 1 ? `Final founding spot: ${FOUNDING_MONTHS} months free` : `New creators get ${FOUNDING_MONTHS} months free`}
      </span>
      <ArrowRight aria-hidden="true" className="size-4 text-mute transition-transform duration-(--dur-fast) group-hover:translate-x-0.5" />
    </a>
  );
}

async function HeroPillLive() {
  const founding = await getFoundingStatus();
  return <HeroPillView founding={founding} launch={launchPhase(new Date())} />;
}

function HeroOfferNoteView({ founding, proSavings }: { founding: FoundingStatus; proSavings: string }) {
  return (
    <p className="animate-rise text-sm text-mute [animation-delay:240ms]">
      {founding.isOpen ? (
        <>
          New creators get {FOUNDING_MONTHS} months free while founding spots last ({founding.remaining} left), then a {TRIAL_DAYS}-day free trial.{" "}
        </>
      ) : (
        <>{TRIAL_DAYS}-day (1 month) free trial, no card needed. </>
      )}
      {CARD_FEES_NOTE}{" "}
      <a href="#compare" className="font-semibold text-ink underline decoration-line underline-offset-4 hover:decoration-ink">
        Coming from {STAN.name}? Save {proSavings} a year.
      </a>
    </p>
  );
}

async function HeroOfferNoteLive({ proSavings }: { proSavings: string }) {
  const founding = await getFoundingStatus();
  return <HeroOfferNoteView founding={founding} proSavings={proSavings} />;
}

export function Hero() {
  const proSavings = formatWholeDollars(yearlySavingsCents(STAN.creatorProCents, PLANNED_PRICE_CENTS.pro));
  return (
    <section aria-labelledby="hero-title" className="relative overflow-hidden pt-14 pb-20 sm:pt-20 lg:pb-28">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[36rem] bg-dots mask-fade-b" />
      <Container className="relative flex flex-col items-center gap-14 sm:gap-16">
        <div className="flex max-w-3xl flex-col items-center gap-6 text-center">
          <Suspense fallback={<HeroPillView founding={CLOSED_FOUNDING_STATUS} />}>
            <HeroPillLive />
          </Suspense>
          <h1 id="hero-title" className="animate-rise text-display-xl text-balance [animation-delay:60ms]">
            Open your own stall.{" "}
            <span className="sm:whitespace-nowrap">
              <span className="text-blue">0%</span> transaction fees.
            </span>
          </h1>
          <p className="max-w-xl animate-rise text-body-l text-mute text-pretty [animation-delay:120ms] sm:text-lg">
            Pickstall gives you one tap-to-buy page for your digital products, courses and coaching calls, made for the phone your followers already hold. No code. No cut of your sales.
          </p>
          <div className="flex w-full animate-rise flex-col gap-3 [animation-delay:180ms] sm:w-auto sm:flex-row">
            <Button asChild size="lg" className="px-7">
              <Link href="/signup">
                Claim your stall
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="secondary" className="px-7">
              <a href="#demo">Try the demo</a>
            </Button>
          </div>
          <Suspense fallback={<HeroOfferNoteView founding={CLOSED_FOUNDING_STATUS} proSavings={proSavings} />}>
            <HeroOfferNoteLive proSavings={proSavings} />
          </Suspense>
        </div>

        <div id="demo" className="w-full max-w-5xl animate-rise scroll-mt-24 [animation-delay:300ms]">
          <StallDemo />
        </div>
      </Container>
    </section>
  );
}

const PROOF = [
  { icon: BadgeCheck, value: "0%", label: "Platform fee. PayPal or Stripe fees still apply." },
  { icon: CreditCard, value: "PayPal or Stripe", label: "You choose who processes your payments" },
  { icon: Wallet, value: "Direct", label: "Money goes to your own account" },
  { icon: Lock, value: "Verified", label: "Access only after a confirmed payment" },
] as const;

/** Proof that is true today: how money and access work. No logos, counts or quotes we don't have. */
export function ProofStrip() {
  return (
    <section aria-label="How Pickstall handles your money" className="border-y border-line">
      <Container className="grid grid-cols-2 lg:grid-cols-4">
        {PROOF.map(({ icon: Icon, value, label }, index) => (
          <div
            key={label}
            className={cn(
              "flex flex-col gap-2 border-line py-7 pr-4 sm:pr-6",
              index % 2 === 1 && "border-l pl-4 sm:pl-6",
              index >= 2 && "border-t lg:border-t-0",
              index === 2 && "lg:border-l lg:pl-6",
            )}
          >
            <Icon aria-hidden="true" className="size-5 text-blue" />
            <p className="font-display text-money-l tabular-nums">{value}</p>
            <p className="text-sm text-mute">{label}</p>
          </div>
        ))}
      </Container>
    </section>
  );
}
