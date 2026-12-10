import { Rocket } from "lucide-react";

import { PAYMENTS_OPEN_LABEL } from "@/lib/config";
import { launchDateLabel } from "@/lib/landing/launch";

/**
 * Early access (D-160): shown on every dashboard page until launch day. Tells an early creator what
 * they can do now and when payments and publishing open. Hidden from launch day on.
 */
export function EarlyAccessBanner() {
  const launch = launchDateLabel("long");
  return (
    <section aria-labelledby="early-access-title" className="flex flex-col gap-3 rounded-lg border-2 border-border-strong bg-yellow-soft p-4 shadow-hard-sm sm:flex-row sm:items-start sm:gap-4">
      <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-yellow text-on-yellow">
        <Rocket className="size-5" />
      </span>
      <div className="flex min-w-0 flex-col gap-2">
        <h2 id="early-access-title" className="font-display text-h4">
          You&apos;re early! Pickstall launches on {launch}.
        </h2>
        <ol className="flex flex-col gap-1 text-sm sm:flex-row sm:flex-wrap sm:gap-x-5">
          <li>
            <span className="font-semibold">Now:</span> add your products and design your store.
          </li>
          <li>
            <span className="font-semibold">From {PAYMENTS_OPEN_LABEL}:</span> connect PayPal or Stripe.
          </li>
          <li>
            <span className="font-semibold">{launch}:</span> publish and share your link.
          </li>
        </ol>
        <p className="text-xs text-mute">Your free time starts counting on launch day, not today.</p>
      </div>
    </section>
  );
}
