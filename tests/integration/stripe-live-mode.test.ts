import { beforeEach, describe, expect, it, vi } from "vitest";

// D-142 on a real MongoDB: the checkout really loads the saved connection mode, so with a live key
// live stores can sell and test ones cannot, and connecting again keeps products published.

const env = vi.hoisted(() => {
  process.env.STRIPE_SECRET_KEY = "sk_test_integration";
  process.env.STRIPE_CONNECT_WEBHOOK_SECRET = "whsec_connect_integration";
  return { live: false };
});
vi.mock("next/server", async () => ({ ...(await vi.importActual<object>("next/server")), connection: async () => undefined }));
vi.mock("@/lib/payments/test-account", async () => ({ ...(await vi.importActual<object>("@/lib/payments/test-account")), liveKey: () => env.live }));

import { collections, type StoreDoc } from "@/lib/db/collections";
import { loadCheckoutContext } from "@/lib/orders/queries";
import { storeCanTakeStripe } from "@/lib/payments/seller-status";
import { findStoreByOwner, setStoreStripeConnection } from "@/lib/stores/queries";

import { seedProduct, seedStore } from "./fixtures";

beforeEach(() => {
  env.live = false;
});

async function shop(overrides: Partial<StoreDoc>) {
  const store = await seedStore({ isPublished: true, stripeAccountId: "acct_creator", stripeChargesEnabled: true, ...overrides });
  const product = await seedProduct(store._id, { status: "published" });
  const canSell = async () => {
    const context = await loadCheckoutContext(store.slug, product.slug);
    if (!context) throw new Error("The checkout did not load.");
    return storeCanTakeStripe(context.store);
  };
  return { store, product, canSell };
}

describe("Stripe connection mode at checkout", () => {
  it("lets only connections in the key's mode sell", async () => {
    const shops = [await shop({}), await shop({ stripeLivemode: false }), await shop({ stripeLivemode: true })];
    const all = () => Promise.all(shops.map((item) => item.canSell()));
    expect(await all()).toEqual([true, true, false]);
    env.live = true;
    expect(await all()).toEqual([false, false, true]);
  });

  it("connecting a live account again fixes that store only, and its products stay published", async () => {
    const mine = await shop({ stripeLivemode: false });
    const other = await shop({ stripeLivemode: false });
    env.live = true;
    expect((await findStoreByOwner(mine.store.ownerId))?.stripe).toMatchObject({ connected: true, wrongMode: true });

    await setStoreStripeConnection(
      mine.store.ownerId,
      { accountId: `acct_${mine.store._id}`, livemode: true, status: { chargesEnabled: true, payoutsEnabled: true, detailsSubmitted: true } },
      { exclusive: true },
    );
    expect((await findStoreByOwner(mine.store.ownerId))?.stripe).toMatchObject({ connected: true, wrongMode: false });
    expect([await mine.canSell(), await other.canSell()]).toEqual([true, false]);
    const { products } = await collections();
    expect((await products.findOne({ _id: mine.product._id }))?.status).toBe("published");
  });
});
