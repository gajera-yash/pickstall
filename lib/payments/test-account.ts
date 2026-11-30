import "server-only";

import { serverEnv } from "@/lib/env.server";

/** True with a live key (`sk_live_` or a restricted `rk_live_`). Events and accounts of the other mode are refused (D-053). */
export function liveKey(key: string | undefined = serverEnv.STRIPE_SECRET_KEY): boolean {
  return Boolean(key && (key.startsWith("sk_live_") || key.startsWith("rk_live_")));
}

/** True with a test-mode key (`sk_test_`). Live keys never get the shortcuts that use this. */
export function testMode(): boolean {
  return Boolean(serverEnv.STRIPE_SECRET_KEY?.startsWith("sk_test_"));
}

/** Stands in for a Stripe account in development. Never a real account. */
const MOCK_ACCOUNT_ID = "acct_test_mock";

/**
 * Test-only shortcut (D-034): the founder's own Stripe account can be connected as a store's seller
 * account without Connect OAuth. Null with a live key, always (D-142). Production needs a test key
 * and STRIPE_PLATFORM_ACCOUNT_ID; development falls back to a made-up id.
 */
export function testSellerAccountId(): string | null {
  if (liveKey()) return null;
  if (process.env.NODE_ENV !== "production") return serverEnv.STRIPE_PLATFORM_ACCOUNT_ID ?? MOCK_ACCOUNT_ID;
  return testMode() ? (serverEnv.STRIPE_PLATFORM_ACCOUNT_ID ?? null) : null;
}

/**
 * True when this account id is our own test account (a plain charge, not "on behalf of"). Never with
 * a live key: a plain live charge would put a creator's money into our own account (D-142).
 */
export function isOwnTestAccount(accountId: string | null): boolean {
  if (liveKey() || accountId === null) return false;
  if (accountId === MOCK_ACCOUNT_ID) return true;
  return testMode() && accountId === serverEnv.STRIPE_PLATFORM_ACCOUNT_ID;
}

/** True when real money must never be charged on this account: our own one, or the made-up one. */
export function isBlockedLiveSeller(accountId: string): boolean {
  return liveKey() && (accountId === MOCK_ACCOUNT_ID || accountId === serverEnv.STRIPE_PLATFORM_ACCOUNT_ID);
}
