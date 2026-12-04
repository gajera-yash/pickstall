import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The Stripe row (D-142): a connection in the wrong mode never looks ready, and can be replaced
// without disconnecting, which would unpublish paid products.

const mode = vi.hoisted(() => ({ live: true }));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/lib/stores/actions", () => ({ connectStripeTestAccount: vi.fn(), disconnectStripe: vi.fn(), startStripeConnect: vi.fn() }));
vi.mock("@/lib/payments/connect", () => ({ connectAvailable: () => true }));
vi.mock("@/lib/payments/stripe", () => ({ stripeConfigured: () => true }));
vi.mock("@/lib/payments/test-account", () => ({ liveKey: () => mode.live, testSellerAccountId: () => null }));

import { StripeStatus } from "@/components/dashboard/stripe-status";
import type { CreatorStore } from "@/lib/auth/guards";

const render = (wrongMode: boolean) => {
  const store = { stripeChargesEnabled: true, stripe: { connected: true, payoutsEnabled: true, detailsSubmitted: true, wrongMode } } as CreatorStore;
  return renderToStaticMarkup(createElement(StripeStatus, { store, returnTo: "settings", outcome: null }));
};

beforeEach(() => {
  mode.live = true;
});

describe("StripeStatus", () => {
  it("asks for a live account when only a test one is connected, without showing it as ready", () => {
    const html = render(true);
    expect(html).toContain("Connected in test mode");
    expect(html).toContain("Connect Stripe again");
    expect(html).toContain("Disconnect");
    expect(html).not.toContain("You can take payments");
  });

  it("says the opposite with a test key", () => {
    mode.live = false;
    expect(render(true)).toContain("Connected in live mode, but Pickstall is in test mode");
  });

  it("shows a connection in the right mode as ready, without asking to connect again", () => {
    const html = render(false);
    expect(html).toContain("You can take payments");
    expect(html).not.toContain("Connect Stripe again");
  });
});
