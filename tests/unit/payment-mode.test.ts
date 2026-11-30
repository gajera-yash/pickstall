import { beforeEach, describe, expect, it, vi } from "vitest";

// Test and live money (D-141): which payments are test payments, and which orders count.

const mode = vi.hoisted(() => ({ stripeLive: false, paypal: "sandbox" as "sandbox" | "live" }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/payments/test-account", () => ({ liveKey: () => mode.stripeLive }));
vi.mock("@/lib/payments/paypal-config", () => ({ paypalMode: () => mode.paypal }));

import { countedOrders, countedPayouts, isCountedOrder, isTestOrder, isTestPayment, paymentsLive } from "@/lib/payments/mode";

beforeEach(() => {
  mode.stripeLive = false;
  mode.paypal = "sandbox";
});

describe("payment mode", () => {
  it("follows each provider's own keys, and is live once either is", () => {
    expect([isTestPayment("stripe"), isTestPayment("paypal"), isTestPayment("mock"), paymentsLive()]).toEqual([true, true, true, false]);
    mode.stripeLive = true;
    expect([isTestPayment("stripe"), isTestPayment("paypal"), isTestPayment("mock"), paymentsLive()]).toEqual([false, true, true, true]);
    mode.stripeLive = false;
    mode.paypal = "live";
    expect([isTestPayment("stripe"), isTestPayment("paypal"), paymentsLive()]).toEqual([true, false, true]);
  });

  it("reads the saved mode, and knows older orders without one", () => {
    const stripe = { provider: "stripe" as const, providerSessionId: "cs_test_1" };
    expect(isTestOrder({ ...stripe, testMode: false })).toBe(false); // what was saved wins
    expect(isTestOrder(stripe)).toBe(true);
    expect(isTestOrder({ ...stripe, providerSessionId: "cs_live_1" })).toBe(false);
    expect(isTestOrder({ provider: "paypal", providerSessionId: "5O190127TN364715T" })).toBe(true);
    expect(isTestOrder({ provider: "paypal", providerSessionId: "5O190127TN364715T", testMode: false })).toBe(false);
    expect(isTestOrder({ provider: "mock", providerSessionId: null, testMode: false })).toBe(true);
    expect(isTestOrder({ provider: "free", providerSessionId: null })).toBe(false);
  });

  it("counts everything with test keys, and only real money once live", () => {
    const test = { provider: "paypal" as const, providerSessionId: "X", testMode: true };
    const real = { ...test, testMode: false };
    expect([isCountedOrder(test), isCountedOrder(real)]).toEqual([true, true]);
    expect(countedOrders()).toEqual({});
    expect(countedPayouts()).toEqual({});
    mode.stripeLive = true; // PayPal is still in sandbox: its test sales are out too
    expect([isCountedOrder(test), isCountedOrder(real)]).toEqual([false, true]);
    expect(countedOrders()).toHaveProperty("$nor");
    expect(countedPayouts()).toEqual({ testMode: false });
  });
});
