import "server-only";

import type { Filter } from "mongodb";

import type { AffiliatePayoutDoc, OrderDoc } from "@/lib/db/collections";
import { paypalMode } from "@/lib/payments/paypal-config";
import { liveKey } from "@/lib/payments/test-account";

// Test and live money (D-141). While every payment key is a test key, test sales count, so a
// creator can try everything. As soon as PayPal or Stripe is live, test sales leave every total for
// good, also those of a provider that is still in test mode: real and test money never mix. Test
// orders stay in the order list, marked "Test", and buyers keep their access.

/** Whether a payment started now with this provider is a test payment. Saved on the order. */
export function isTestPayment(provider: "paypal" | "stripe" | "mock"): boolean {
  if (provider === "stripe") return !liveKey();
  if (provider === "paypal") return paypalMode() !== "live";
  return true;
}

/** True once any provider takes real money. */
export function paymentsLive(): boolean {
  return liveKey() || paypalMode() === "live";
}

/** Stripe's test-mode session ids. Used only for orders from before `testMode` was saved. */
const STRIPE_TEST_SESSION = /^cs_test_/;

/**
 * Whether an order was paid with test keys. Orders from before D-141 have no `testMode`: every
 * PayPal order then was a sandbox one, because live mode came later. Free orders (no payment) are
 * never test orders.
 */
export function isTestOrder(order: Pick<OrderDoc, "provider" | "testMode" | "providerSessionId">): boolean {
  if (order.provider === "mock") return true;
  if (order.provider === "free") return false;
  if (typeof order.testMode === "boolean") return order.testMode;
  return order.provider === "paypal" || STRIPE_TEST_SESSION.test(order.providerSessionId ?? "");
}

/** Whether an order counts in totals now: every order in test mode, only real ones once live. */
export function isCountedOrder(order: Pick<OrderDoc, "provider" | "testMode" | "providerSessionId">): boolean {
  return !paymentsLive() || !isTestOrder(order);
}

/**
 * The orders that count in totals now, as a filter to spread into a `$match` (it uses only `$nor`).
 * The same rule as `isCountedOrder`.
 */
export function countedOrders(): Filter<OrderDoc> {
  if (!paymentsLive()) return {};
  const unmarked = { testMode: { $exists: false } };
  return {
    $nor: [
      { provider: "mock" },
      { provider: { $in: ["paypal", "stripe"] }, testMode: true },
      { provider: "paypal", ...unmarked },
      { provider: "stripe", ...unmarked, providerSessionId: STRIPE_TEST_SESSION },
    ],
  };
}

/**
 * The affiliate payments that count now. One recorded in test mode was for test commission, so it
 * must not lower what is owed on real sales. Payments from before D-141 were all in test mode.
 */
export function countedPayouts(): Filter<AffiliatePayoutDoc> {
  return paymentsLive() ? { testMode: false } : {};
}
