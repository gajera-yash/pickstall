import "server-only";

import { countedOrders } from "@/lib/payments/mode";
import { collections } from "@/lib/db/collections";

// Sales per product for the products table (D-103): paid orders and revenue. An order bump's price
// is part of its main order's total, so it is moved from the main product to the bump product: each
// product shows what it earned. The $0 bump order itself is never counted. Only the session owner's store.

export type ProductSales = { orders: number; revenueCents: number };

type Row = { _id: string; orders: number; revenueCents: number };

export async function salesByProduct(storeId: string): Promise<Map<string, ProductSales>> {
  const { orders } = await collections();
  const [result] = await orders
    .aggregate<{ main: Row[]; bumps: Row[] }>([
      { $match: { storeId, status: "paid", bumpOf: { $in: [null] }, ...countedOrders() } },
      {
        $facet: {
          main: [{ $group: { _id: "$productId", orders: { $sum: 1 }, revenueCents: { $sum: { $subtract: ["$totalCents", { $ifNull: ["$bump.priceCents", 0] }] } } } }],
          bumps: [{ $match: { "bump.productId": { $type: "string" } } }, { $group: { _id: "$bump.productId", orders: { $sum: 1 }, revenueCents: { $sum: "$bump.priceCents" } } }],
        },
      },
    ])
    .toArray();
  const sales = new Map<string, ProductSales>();
  for (const row of [...(result?.main ?? []), ...(result?.bumps ?? [])]) {
    const current = sales.get(row._id) ?? { orders: 0, revenueCents: 0 };
    sales.set(row._id, { orders: current.orders + row.orders, revenueCents: current.revenueCents + row.revenueCents });
  }
  return sales;
}
