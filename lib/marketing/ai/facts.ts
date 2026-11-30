import { FOUNDING_MONTHS, FOUNDING_SPOTS, PLANNED_PRICE_CENTS, TRIAL_DAYS } from "@/lib/config";

// The only facts a DM draft may state (D-121). Our prices come from lib/config.ts. Competitor
// prices were read on 2026-11-23 from third-party reviews (docs/MARKETING_PLAN.md, sources there):
// re-check stan.store and gumroad.com/pricing and update this file if they change.

const dollars = (cents: number) => `$${Math.round(cents / 100)}`;

export const PICKSTALL_FACTS = {
  starter: dollars(PLANNED_PRICE_CENTS.starter),
  pro: dollars(PLANNED_PRICE_CENTS.pro),
  foundingOffer: `free for ${FOUNDING_MONTHS} months, and the founder sets up the store and moves the products over`,
  trial: `Every new store starts with a ${TRIAL_DAYS}-day free trial, no card needed.`,
  fees: "0% transaction fees from Pickstall; normal PayPal or Stripe processing fees still apply",
} as const;

/** The offer line for AI writers (D-143). Spots are first come, first served, so none is ever promised. */
export const FOUNDING_OPEN_FACT = `Founding offer, ${FOUNDING_SPOTS} spots in total, while spots last: ${PICKSTALL_FACTS.foundingOffer}. Never say a spot is reserved or how many are left.`;
export const FOUNDING_CLOSED_FACT = `${PICKSTALL_FACTS.trial} Never mention a founding offer, founding spots or ${FOUNDING_MONTHS} free months, even if an example does.`;

export const COMPETITOR_FACTS = {
  checkedOn: "2026-11-23",
  stanCreatorPro: "$99",
  stanProFeatures: "email broadcasts, upsells and discount codes",
  gumroadFee: "10% + $0.50 per sale",
} as const;
