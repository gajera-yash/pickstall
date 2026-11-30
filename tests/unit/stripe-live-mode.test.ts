import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// D-142: with a live key, real money only ever moves on a creator's own live connection. Our own
// account, the made-up one and test connections are refused, and nothing reaches Stripe.

const env = vi.hoisted(() => ({
  serverEnv: {
    STRIPE_SECRET_KEY: "sk_test_unit" as string | undefined,
    STRIPE_CONNECT_WEBHOOK_SECRET: "whsec_unit",
    STRIPE_CONNECT_CLIENT_ID: "ca_unit",
    STRIPE_PLATFORM_ACCOUNT_ID: "acct_platform" as string | undefined,
  },
}));
const stripe = vi.hoisted(() => ({ create: vi.fn(), refund: vi.fn(), deauthorize: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/env.server", () => env);
vi.mock("@/lib/logger", () => ({ logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("stripe", () => ({
  default: class {
    checkout = { sessions: { create: stripe.create } };
    refunds = { create: stripe.refund };
    oauth = { deauthorize: stripe.deauthorize };
  },
}));

import { deauthorizeAccount } from "@/lib/payments/connect";
import { storeCanTakeStripe, stripeInWrongMode } from "@/lib/payments/seller-status";
import { normalizeStripeEvent, stripeProvider } from "@/lib/payments/stripe";
import { isOwnTestAccount, testSellerAccountId } from "@/lib/payments/test-account";

const LIVE_KEYS = ["sk_live_unit", "rk_live_unit"];
const OWN = ["acct_platform", "acct_test_mock"];
const checkout = (connectedAccountId: string) =>
  stripeProvider.createCheckout({ orderId: "o1", title: "Guide", amountCents: 999, currency: "usd", buyerEmail: "b@example.com", successUrl: "https://x.test/ok", cancelUrl: "https://x.test/no", connectedAccountId });
const refund = (connectedAccountId: string) => stripeProvider.refund({ orderId: "o1", providerPaymentId: "pi_1", amountCents: 999, connectedAccountId });

beforeEach(() => {
  env.serverEnv.STRIPE_SECRET_KEY = "sk_test_unit";
  env.serverEnv.STRIPE_PLATFORM_ACCOUNT_ID = "acct_platform";
  stripe.create.mockReset().mockResolvedValue({ id: "cs_1", url: "https://checkout.stripe.com/c/1" });
  stripe.refund.mockReset().mockResolvedValue({ id: "re_1" });
  stripe.deauthorize.mockReset().mockResolvedValue({});
});
afterEach(() => vi.unstubAllEnvs());

describe("the test account shortcut", () => {
  it.each(["production", "development"])("is never offered with a live key (%s)", (nodeEnv) => {
    vi.stubEnv("NODE_ENV", nodeEnv);
    for (const key of LIVE_KEYS) {
      env.serverEnv.STRIPE_SECRET_KEY = key;
      expect(testSellerAccountId()).toBeNull();
      for (const id of OWN) expect(isOwnTestAccount(id)).toBe(false);
    }
  });

  it("needs a test key in production, and still works without keys in development", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(testSellerAccountId()).toBe("acct_platform");
    env.serverEnv.STRIPE_SECRET_KEY = undefined;
    expect(testSellerAccountId()).toBeNull();
    vi.stubEnv("NODE_ENV", "development");
    env.serverEnv.STRIPE_PLATFORM_ACCOUNT_ID = undefined;
    expect(testSellerAccountId()).toBe("acct_test_mock");
    expect(isOwnTestAccount("acct_test_mock")).toBe(true);
  });
});

describe("a store's connection mode", () => {
  const store = (stripeLivemode?: boolean) => ({ _id: "s1", currency: "usd", stripeAccountId: "acct_creator", stripeChargesEnabled: true, stripeLivemode });

  it("must match the key; a missing mode is a test connection", () => {
    expect([undefined, false, true].map((mode) => storeCanTakeStripe(store(mode)))).toEqual([true, true, false]);
    env.serverEnv.STRIPE_SECRET_KEY = "sk_live_unit";
    expect([undefined, false, true].map((mode) => storeCanTakeStripe(store(mode)))).toEqual([false, false, true]);
    expect([undefined, false, true].map((mode) => stripeInWrongMode(store(mode)))).toEqual([true, true, false]);
    expect(stripeInWrongMode({ stripeAccountId: null })).toBe(false);
  });
});

describe("live payments", () => {
  it.each(LIVE_KEYS)("refuse our own and the made-up account before calling Stripe (%s)", async (key) => {
    env.serverEnv.STRIPE_SECRET_KEY = key;
    for (const id of OWN) {
      await expect(checkout(id)).rejects.toThrow();
      await expect(refund(id)).rejects.toThrow();
      await deauthorizeAccount(id);
    }
    expect(stripe.create).not.toHaveBeenCalled();
    expect(stripe.refund).not.toHaveBeenCalled();
    expect(stripe.deauthorize).not.toHaveBeenCalled();
  });

  it("still go directly to a creator's own account", async () => {
    env.serverEnv.STRIPE_SECRET_KEY = "sk_live_unit";
    await checkout("acct_creator");
    await refund("acct_creator");
    expect(stripe.create.mock.calls[0]![1]).toMatchObject({ stripeAccount: "acct_creator" });
    expect(stripe.refund.mock.calls[0]![1]).toMatchObject({ stripeAccount: "acct_creator" });
  });

  it("leave test payments on our own account working with a test key", async () => {
    await checkout("acct_platform");
    expect(stripe.create.mock.calls[0]![1]).not.toHaveProperty("stripeAccount");
  });
});

describe("live webhooks", () => {
  type StripeEvent = Parameters<typeof normalizeStripeEvent>[0];
  const event = (type: string, object: Record<string, unknown>, account?: string) =>
    ({ id: "evt_1", object: "event", type, livemode: true, account, data: { object } }) as unknown as StripeEvent;
  const session = { id: "cs_live_1", object: "checkout.session", mode: "payment", metadata: { order_id: "o1" }, payment_status: "paid", payment_intent: "pi_1", amount_total: 999, currency: "usd" };

  it("take no store sale from the platform endpoint, but still take plan billing and creators' sales", () => {
    env.serverEnv.STRIPE_SECRET_KEY = "sk_live_unit";
    expect(normalizeStripeEvent(event("checkout.session.completed", session), "platform")).toBeNull();
    expect(normalizeStripeEvent(event("customer.subscription.updated", { id: "sub_1", object: "subscription" }), "platform")).toMatchObject({ type: "billing.subscription" });
    expect(normalizeStripeEvent(event("checkout.session.completed", session, "acct_creator"), "connect")).toMatchObject({ type: "payment.succeeded", account: "acct_creator" });
  });
});
