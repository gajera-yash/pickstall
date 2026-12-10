import "server-only";

import { PAYMENTS_OPEN_LABEL } from "@/lib/config";
import { paymentsLive } from "@/lib/payments/mode";

// Early access (D-160). On the live site, creators connect payments and publish only once payments
// are live (PAYPAL_MODE=live or a live Stripe key): a sandbox PayPal app saved before then would stop
// working when the server goes live, and a published store could not take real money. Development and
// the sandbox stay open, so everything can still be tried with test keys.

export function paymentsOpenForCreators(): boolean {
  return process.env.NODE_ENV !== "production" || paymentsLive();
}

export const PAYMENTS_CLOSED_MESSAGE = `Live payments open on ${PAYMENTS_OPEN_LABEL}. Until then, add your products and design your store.`;

export const PUBLISH_CLOSED_MESSAGE = `You can publish once live payments open on ${PAYMENTS_OPEN_LABEL}. Until then, add your products and design your store.`;
