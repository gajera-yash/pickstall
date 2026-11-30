import { beforeEach, describe, expect, it, vi } from "vitest";

// Stripe Checkout (D-053, D-141): a direct charge on the creator's account, without any platform
// fee or transfer, with the store's name at the top of Stripe's page (QA #7).

const stripe = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/env.server", () => ({ serverEnv: { STRIPE_SECRET_KEY: "sk_test_x", STRIPE_CONNECT_WEBHOOK_SECRET: "whsec_x" } }));
vi.mock("stripe", () => ({
  default: class {
    checkout = { sessions: { create: stripe.create } };
  },
}));

import { stripeProvider } from "@/lib/payments/stripe";

const input = { orderId: "order-1", title: "Guide", amountCents: 999, currency: "usd", buyerEmail: "b@example.com", successUrl: "https://x.test/ok", cancelUrl: "https://x.test/no", connectedAccountId: "acct_creator" };

beforeEach(() => {
  stripe.create.mockReset().mockResolvedValue({ id: "cs_test_1", url: "https://checkout.stripe.com/c/1" });
});

describe("stripeProvider.createCheckout", () => {
  it("shows the store's name and charges directly on the creator's account", async () => {
    await stripeProvider.createCheckout({ ...input, sellerName: "Jetal" });
    const [params, options] = stripe.create.mock.calls[0]!;
    expect(params.branding_settings).toEqual({ display_name: "Jetal" });
    expect(options).toMatchObject({ stripeAccount: "acct_creator", idempotencyKey: "checkout:order-1" });
    expect(JSON.stringify(params)).not.toMatch(/application_fee|transfer|on_behalf_of/);
  });

  it("sends no name when there is none", async () => {
    await stripeProvider.createCheckout(input);
    expect(stripe.create.mock.calls[0]![0]).not.toHaveProperty("branding_settings");
  });
});
