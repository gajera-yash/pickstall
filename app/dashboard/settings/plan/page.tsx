import type { Metadata } from "next";
import { Check, X } from "lucide-react";
import { after } from "next/server";
import { Suspense } from "react";
import { preconnect } from "react-dom";

import { PlanSubmitButton } from "@/components/dashboard/plan-submit-button";
import { formatPlanDate } from "@/components/dashboard/trial-banner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requireCreator } from "@/lib/auth/guards";
import { PAID_PLANS, PLANNED_PRICE_CENTS, SUPPORT_EMAIL, type PaidPlan } from "@/lib/config";
import { formatWholeDollars } from "@/lib/landing/demo";
import { billingConfigured } from "@/lib/payments/billing";
import { paypalBillingConfigured, warmPayPalBilling } from "@/lib/payments/paypal-billing";
import { activeProvider, paypalMode } from "@/lib/payments/paypal-config";
import { liveKey } from "@/lib/payments/test-account";
import { SUSPENDED_MESSAGE, can, planLimits, type StoreAccess } from "@/lib/plans/access";
import { PLAN_FEATURE_GROUPS } from "@/lib/plans/catalog";
import { countCourses, videoSecondsUsed } from "@/lib/plans/usage";
import { countSubscribed } from "@/lib/subscribers/queries";
import { Progress } from "@/components/ui/progress";
import { cancelPlan, openBillingPortal, startSubscription } from "@/lib/plans/actions";
import { billingOfOwner } from "@/lib/plans/billing-queries";

export const metadata: Metadata = { title: "Plan settings" };

// Settings > Plan (D-072, D-073): the free period or paid plan, subscribe, switch and manage billing.
// Every button is a plain form that ends in a redirect, so the page works without client code.

export default function PlanSettingsPage({ searchParams }: PageProps<"/dashboard/settings/plan">) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-lg" />}>
      <PlanContent searchParams={searchParams} />
    </Suspense>
  );
}

const PLAN_LABELS: Record<PaidPlan, { name: string; blurb: string }> = {
  starter: { name: "Starter", blurb: "Everything to open your store and sell digital products and courses." },
  pro: { name: "Pro", blurb: "For creators who sell calls and want every growth tool." },
};

/** Messages after a button or the trip to PayPal (or Stripe). Only these keys are shown; anything else is ignored. */
const OUTCOMES: Record<string, { variant: "info" | "success" | "warning" | "error"; text: string }> = {
  success: { variant: "success", text: "Thank you! Your plan is active and your store is open." },
  pending: { variant: "info", text: "Thanks! Your plan turns on as soon as the payment is confirmed, usually within a minute. Refresh this page." },
  cancelled: { variant: "info", text: "No changes made. You can choose a plan any time." },
  switched: { variant: "success", text: "Plan changed. Your next payment is at the new price." },
  plan_cancelled: { variant: "info", text: "Your plan is cancelled. It stays active until the end of the month you paid for, then your store pauses." },
  provider_changed: { variant: "warning", text: "Your plan is still billed through Stripe, so it can't be changed here. Email us and we'll move it for you." },
  same_plan: { variant: "info", text: "You are already on that plan." },
  slow: { variant: "warning", text: "Slow down a little, then try again." },
  no_customer: { variant: "info", text: "Choose a plan first; billing settings appear after your first payment." },
  unavailable: { variant: "warning", text: "Paid plans aren't set up on this server yet." },
  error: { variant: "error", text: "Something went wrong with the payment service. Nothing was charged twice. Please try again." },
};

function statusOf(access: StoreAccess): { badge: { label: string; variant: "live" | "testMode" | "draft" }; text: string } {
  const end = access.endsAt ? formatPlanDate(access.endsAt) : null;
  const planName = access.plan ? PLAN_LABELS[access.plan].name : "";
  switch (access.state) {
    case "active":
      return access.cancelsAtPeriodEnd
        ? { badge: { label: `${planName}, ending`, variant: "testMode" }, text: `You cancelled your plan. It stays active until ${end}, then your store pauses.` }
        : { badge: { label: planName, variant: "live" }, text: end ? `Your ${planName} plan renews on ${end}.` : `You are on the ${planName} plan.` };
    case "past_due":
      return { badge: { label: "Payment failed", variant: "testMode" }, text: "Your last payment didn't go through. It will be tried again; update your payment method under Manage billing so your store stays open." };
    case "founding":
      return { badge: { label: "Founding creator", variant: "live" }, text: `Free until ${end}. Pick a plan any time before then to keep your store open afterwards.` };
    case "paused":
      return { badge: { label: "Paused", variant: "draft" }, text: "Your store is hidden from buyers and checkout is off until you pick a plan. Nothing is deleted." };
    case "suspended":
      return { badge: { label: "Suspended", variant: "draft" }, text: SUSPENDED_MESSAGE };
    case "trial":
      return end
        ? { badge: { label: "Free trial", variant: "testMode" }, text: `Your free trial ends on ${end}. Pick a plan before then and nothing pauses.` }
        : { badge: { label: "Free trial", variant: "testMode" }, text: "You are on the free trial." };
  }
}

async function PlanContent({ searchParams }: Pick<PageProps<"/dashboard/settings/plan">, "searchParams">) {
  const [{ user, store }, params] = await Promise.all([requireCreator("/dashboard/settings/plan"), searchParams]);
  const billing = await billingOfOwner(user.id);
  const status = statusOf(store.access);
  const outcomeKey = typeof params.billing === "string" && Object.hasOwn(OUTCOMES, params.billing) ? params.billing : null;
  const outcome = outcomeKey ? OUTCOMES[outcomeKey] : null;
  const current = store.access.plan;
  // PayPal plans by default (D-118); Stripe Billing only when PAYMENT_PROVIDER=stripe.
  const paypal = activeProvider() === "paypal";
  const ready = paypal ? paypalBillingConfigured() : billingConfigured();
  const testMode = paypal ? paypalMode() === "sandbox" : !liveKey();
  const provider = paypal ? "PayPal" : "Stripe";
  const canManage = paypal ? Boolean(billing?.subscriptionId?.startsWith("I-")) : Boolean(billing?.customerId);
  if (paypal && ready) {
    preconnect(testMode ? "https://www.sandbox.paypal.com" : "https://www.paypal.com");
    try {
      after(() => warmPayPalBilling());
    } catch {
      // No-op outside request context.
    }
  }
  // What the store uses of its plan (D-098). Never blocks the page if the database is slow.
  const [courses, videoSeconds, subscribed] = await Promise.all([countCourses(store.id).catch(() => 0), videoSecondsUsed(store.id).catch(() => 0), countSubscribed(store.id).catch(() => 0)]);
  const limits = planLimits(store.access);

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-h3">Plan</h2>
          <Badge variant={status.badge.variant}>{status.badge.label}</Badge>
          {ready && testMode && <Badge variant="testMode">Test mode</Badge>}
        </div>
        <p className="text-sm text-mute">{status.text}</p>
      </CardHeader>

      {outcome && (
        <Alert variant={outcome.variant}>
          <AlertDescription>{outcome.text}</AlertDescription>
        </Alert>
      )}

      <section aria-labelledby="usage-title" className="flex flex-col gap-3 rounded-md border border-line p-4">
        <h3 id="usage-title" className="font-semibold">
          Your usage{current ? "" : " (free period: Pro tools, with these limits)"}
        </h3>
        <UsageRow label="Courses" used={courses} max={limits.maxCourses} />
        <UsageRow label="Hours of course video" used={Math.round((videoSeconds / 3600) * 10) / 10} max={limits.videoHours} />
        <UsageRow label="Email subscribers" used={subscribed} max={limits.emailSubscribers} />
        <p className="text-sm text-mute">
          Coaching calls: {can(store.access, "coaching") ? "included" : "Pro"} · Upsells: {can(store.access, "upsells") ? "included" : "Pro"} · Automations: {can(store.access, "automations") ? "included" : "Pro"}
        </p>
      </section>

      <ul className="grid gap-3 sm:grid-cols-2">
        {PAID_PLANS.map((plan) => {
          const isCurrent = current === plan;
          return (
            <li key={plan} className={`flex flex-col gap-3 rounded-md border p-4 ${isCurrent ? "border-blue bg-blue-soft" : "border-line"}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">{PLAN_LABELS[plan].name}</span>
                {isCurrent && (
                  <Badge variant="live">
                    <Check aria-hidden="true" className="size-3.5" />
                    Current
                  </Badge>
                )}
              </div>
              <span className="font-display text-money-m tabular-nums">
                {formatWholeDollars(PLANNED_PRICE_CENTS[plan])}
                <span className="text-sm font-normal text-mute"> / month</span>
              </span>
              <span className="text-sm text-mute">{PLAN_LABELS[plan].blurb}</span>
              <PlanFeatures plan={plan} />
              {!isCurrent && (
                <form action={startSubscription.bind(null, plan)}>
                  <PlanSubmitButton
                    variant={plan === "pro" ? "default" : "secondary"}
                    className="w-full"
                    disabled={!ready}
                    pendingLabel={current ? "Updating plan…" : paypal ? "Opening PayPal…" : "Opening Stripe…"}
                  >
                    {current ? `Switch to ${PLAN_LABELS[plan].name}` : `Choose ${PLAN_LABELS[plan].name}`}
                  </PlanSubmitButton>
                </form>
              )}
            </li>
          );
        })}
      </ul>

      {canManage && (
        <div className="flex flex-wrap gap-2">
          <form action={openBillingPortal}>
            <PlanSubmitButton variant="secondary" disabled={!ready} pendingLabel="Opening…">
              Manage billing
            </PlanSubmitButton>
          </form>
          {paypal && current && !store.access.cancelsAtPeriodEnd && (
            <form action={cancelPlan}>
              <PlanSubmitButton variant="ghost" className="text-danger" disabled={!ready} pendingLabel="Cancelling…">
                Cancel plan
              </PlanSubmitButton>
            </form>
          )}
        </div>
      )}

      <p className="text-sm text-mute">
        Payment for your plan is handled by {provider}; Pickstall never sees your card. Cancel any time: your plan stays active until the end of the paid month.{" "}
        PayPal or Stripe processing fees on your own sales still apply. Questions:{" "}
        <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-blue underline underline-offset-4">
          {SUPPORT_EMAIL}
        </a>
        .
      </p>
    </Card>
  );
}

/** One limit of the plan: "3 of 5", or "3 (unlimited)", with a bar when it has a limit. */
function UsageRow({ label, used, max }: { label: string; used: number; max: number | null }) {
  const full = max !== null && used >= max;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span>{label}</span>
        <span className={`tabular-nums ${full ? "font-semibold text-danger" : "text-mute"}`}>
          {used.toLocaleString("en")} {max === null ? "(unlimited)" : `of ${max.toLocaleString("en")}`}
        </span>
      </div>
      {max !== null && <Progress value={Math.min(100, Math.round((used / max) * 100))} max={100} aria-label={`${label} used`} />}
    </div>
  );
}

/** What a plan includes, grouped, with a check or a cross per feature (D-103). */
function PlanFeatures({ plan }: { plan: PaidPlan }) {
  return (
    <div className="flex flex-col gap-3 border-t border-line pt-3">
      {PLAN_FEATURE_GROUPS.map((group) => (
        <div key={group.title} className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold tracking-wide text-mute uppercase">{group.title}</span>
          <ul className="flex flex-col gap-1.5">
            {group.rows.map((row) => {
              const value = row.values[plan];
              const included = value !== false;
              return (
                <li key={row.label} className={`flex items-start gap-2 text-sm ${included ? "" : "text-mute"}`}>
                  {included ? <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-mint" /> : <X aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-mute" />}
                  <span>
                    <span className="sr-only">{included ? "Included: " : "Not included: "}</span>
                    {row.label}
                    {typeof value === "string" && <span className="font-semibold">: {value}</span>}
                    {row.hint && <span className="block text-xs text-mute">{row.hint}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
