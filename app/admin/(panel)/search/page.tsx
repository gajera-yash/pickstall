import { Search } from "lucide-react";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";

import { AdminPageTitle, PlanBadge, queryText } from "@/components/admin/admin-ui";
import { formatDay } from "@/components/dashboard/orders-ui";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAdmin } from "@/lib/admin/guard";
import { canAccess } from "@/lib/admin/permissions";
import { adminListProducts, adminListStores, adminOrderList } from "@/lib/admin/queries";
import { withQuery } from "@/lib/orders/params";
import { formatMoney } from "@/lib/products/money";

const SHOWN = 5;

// One search across the admin (D-153): creators (name, username, owner email), orders (id, buyer
// email, product title) and products (title), five of each with a link to the full list.
export default function AdminSearchPage({ searchParams }: PageProps<"/admin/search">) {
  return (
    <>
      <AdminPageTitle title="Search" description="Creators, orders and products at once. Emails must be exact." />
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-lg" />}>
        <SearchContent searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function SearchContent({ searchParams }: Pick<PageProps<"/admin/search">, "searchParams">) {
  const [admin, raw] = await Promise.all([requireAdmin(), searchParams]);
  const q = queryText(raw.q, 200);
  if (!q) {
    return (
      <EmptyState icon={Search} title="Type something to search">
        Use the search box at the top: a store name, an email, an order id or a product title.
      </EmptyState>
    );
  }
  // Staff (D-155) search only the sections they may open.
  const showStores = canAccess(admin, "creators");
  const showOrders = canAccess(admin, "orders");
  const showProducts = canAccess(admin, "products");
  if (!showStores && !showOrders && !showProducts) {
    return (
      <EmptyState icon={Search} title="Search isn't part of your access">
        Search covers Creators, Orders and Products. Ask the owner if you need one of them.
      </EmptyState>
    );
  }
  const [stores, orders, products] = await Promise.all([
    showStores ? adminListStores({ q: q.slice(0, 100) }) : { rows: [], nextBefore: null },
    showOrders ? adminOrderList({ q }) : { rows: [], matched: 0 },
    showProducts ? adminListProducts({ q: q.slice(0, 100) }) : [],
  ]);
  if (stores.rows.length + orders.rows.length + products.length === 0) {
    return (
      <EmptyState icon={Search} title={`Nothing found for "${q}"`}>
        Check the spelling. Emails and order ids must be exact.
      </EmptyState>
    );
  }
  return (
    <div className="grid gap-4 xl:grid-cols-3">
      {showStores && (
      <Group title="Creators" total={stores.rows.length} more={stores.rows.length > SHOWN || Boolean(stores.nextBefore)} href={withQuery("/admin/creators", { q: q.slice(0, 100) })}>
        {stores.rows.slice(0, SHOWN).map((row) => (
          <Row key={row.id} href={`/admin/creators/${row.id}`} title={row.name} sub={`@${row.slug}${row.ownerEmail ? ` · ${row.ownerEmail}` : ""}`} end={<PlanBadge access={row.access} />} />
        ))}
      </Group>
      )}
      {showOrders && (
      <Group title="Orders" total={orders.matched} more={orders.matched > SHOWN} href={withQuery("/admin/orders", { q })}>
        {orders.rows.slice(0, SHOWN).map((row) => (
          <Row
            key={row.id}
            href={withQuery("/admin/orders", { q: row.id })}
            title={row.title}
            sub={`@${row.storeSlug} · ${row.buyerEmail} · ${formatDay(row.createdAt)}`}
            end={<span className="text-sm tabular-nums">{row.totalCents === 0 ? "Free" : formatMoney(row.totalCents, row.currency)}</span>}
          />
        ))}
      </Group>
      )}
      {showProducts && (
      <Group title="Products" total={products.length} more={products.length > SHOWN} href={withQuery("/admin/products", { q: q.slice(0, 100) })}>
        {products.slice(0, SHOWN).map((row) => (
          <Row
            key={row.id}
            href={showStores ? `/admin/creators/${row.storeId}` : withQuery("/admin/products", { q: row.title.slice(0, 100) })}
            title={row.title}
            sub={`@${row.storeSlug} · ${row.sold} orders`}
            end={row.status === "published" ? <Badge variant="live">Published</Badge> : <Badge variant="draft" className="capitalize">{row.status}</Badge>}
          />
        ))}
      </Group>
      )}
    </div>
  );
}

function Group({ title, total, more, href, children }: { title: string; total: number; more: boolean; href: string; children: ReactNode }) {
  return (
    <Card className="gap-3">
      <h2 className="font-display text-h4">
        {title} <span className="text-mute tabular-nums">({total.toLocaleString("en")}{more && total <= SHOWN ? "+" : ""})</span>
      </h2>
      {total === 0 ? <p className="text-sm text-mute">No matches.</p> : <ul className="flex flex-col divide-y divide-line">{children}</ul>}
      {more && (
        <Link href={href} className="text-sm font-semibold text-blue underline underline-offset-4">
          See all {title.toLowerCase()}
        </Link>
      )}
    </Card>
  );
}

function Row({ href, title, sub, end }: { href: string; title: string; sub: string; end: ReactNode }) {
  return (
    <li className="flex items-center gap-3 py-2">
      <Link href={href} className="flex min-w-0 flex-1 flex-col hover:underline">
        <span className="truncate font-semibold">{title}</span>
        <span className="truncate text-xs text-mute">{sub}</span>
      </Link>
      {end}
    </li>
  );
}
