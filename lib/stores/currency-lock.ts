import "server-only";

import { collections } from "@/lib/db/collections";

/**
 * True once anything of this store is saved in its currency (D-046, D-146): a product (archived and
 * deleted ones too), an order, or a coupon for a fixed amount. Amounts are stored in the currency's
 * own units, so changing the currency afterwards would turn $100 into ₹100. Percentage coupons have
 * no amount. `storeId` must come from requireCreator.
 */
export async function isCurrencyLocked(storeId: string): Promise<boolean> {
  const { products, orders, coupons } = await collections();
  const one = { projection: { _id: 1 } } as const;
  const found = await Promise.all([products.findOne({ storeId }, one), orders.findOne({ storeId }, one), coupons.findOne({ storeId, kind: "amount" }, one)]);
  return found.some((doc) => doc !== null);
}
