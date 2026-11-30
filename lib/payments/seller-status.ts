import "server-only";

import { paypalConnectAvailable, paypalMode } from "@/lib/payments/paypal-config";
import { paypalSupportsCurrency } from "@/lib/payments/paypal-money";
import { stripeConfigured } from "@/lib/payments/stripe";
import { liveKey } from "@/lib/payments/test-account";

/** What choosing a store's provider needs to know about the store. */
export type SellerStore = {
  _id: string;
  currency: string;
  paypal?: { mode: "sandbox" | "live" } | null;
  stripeAccountId: string | null;
  stripeChargesEnabled: boolean;
  /** Connected with a live key. Missing on older connections, which were all test ones. */
  stripeLivemode?: boolean;
};

/**
 * True when the store's Stripe account was connected in the other mode (test or live) than our key
 * is in now (D-142). It cannot take payments until the creator connects Stripe again.
 */
export function stripeInWrongMode(store: Pick<SellerStore, "stripeAccountId" | "stripeLivemode">): boolean {
  return store.stripeAccountId !== null && (store.stripeLivemode ?? false) !== liveKey();
}

/** True when the store has a working Stripe seller account, connected in the mode of our key. */
export function storeCanTakeStripe(store: SellerStore): boolean {
  return Boolean(store.stripeAccountId && store.stripeChargesEnabled && !stripeInWrongMode(store) && stripeConfigured());
}

/** True when the store has a working PayPal app. */
export function storeCanTakePayPal(store: SellerStore): boolean {
  return Boolean(store.paypal && store.paypal.mode === paypalMode() && paypalConnectAvailable() && paypalSupportsCurrency(store.currency));
}

/** True when the store has a working seller account for either PayPal or Stripe. */
export function storeCanTakePayments(store: SellerStore): boolean {
  return storeCanTakePayPal(store) || storeCanTakeStripe(store);
}
