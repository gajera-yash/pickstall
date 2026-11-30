import "server-only";

import { listCustomers, listOrders, type OrderRow } from "@/lib/orders/creator-queries";
import { formatMoney } from "@/lib/products/money";
import { listProducts } from "@/lib/products/queries";

// Search in the dashboard's top bar, always inside one store (the id comes from the session).

const MAX_PER_GROUP = 5;

export type SearchHit = { id: string; title: string; detail: string; href: string };
export type StoreSearchResults = { products: SearchHit[]; orders: SearchHit[]; customers: SearchHit[] };

const orderHit = (order: OrderRow): SearchHit => ({
  id: order.id,
  title: order.title,
  detail: `#${order.id.slice(0, 8).toUpperCase()} · ${order.buyerName} · ${formatMoney(order.totalCents, order.currency)}`,
  href: `/dashboard/orders?order=${order.id}`,
});

/**
 * Products by title, orders by the buyer's name or email or by product, and customers by name or
 * email. A customer is opened by one of their order ids, so no email goes into a URL.
 */
export async function searchStore(storeId: string, q: string): Promise<StoreSearchResults> {
  const text = q.toLowerCase();
  const [products, byBuyer, customers] = await Promise.all([
    listProducts(storeId),
    listOrders(storeId, { q, limit: MAX_PER_GROUP }),
    listCustomers(storeId, { q, limit: MAX_PER_GROUP }),
  ]);
  const matching = products.filter((product) => product.title.toLowerCase().includes(text)).slice(0, MAX_PER_GROUP);
  const byProduct = await Promise.all(matching.map((product) => listOrders(storeId, { product: product._id, limit: MAX_PER_GROUP })));
  const orders = new Map([...byBuyer.orders, ...byProduct.flatMap((page) => page.orders)].map((order) => [order.id, order]));

  return {
    products: matching.map((product) => ({ id: product._id, title: product.title, detail: product.status === "published" ? "Published" : product.status === "draft" ? "Draft" : "Archived", href: `/dashboard/products/${product._id}` })),
    orders: [...orders.values()]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, MAX_PER_GROUP)
      .map(orderHit),
    customers: customers.customers.slice(0, MAX_PER_GROUP).map((customer) => ({ id: customer.key, title: customer.name, detail: customer.email, href: `/dashboard/customers?customer=${customer.key}` })),
  };
}
