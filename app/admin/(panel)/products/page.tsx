import { Package } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

import { AdminSearch } from "@/components/admin/admin-search";
import { AdminPageTitle, FilterBar, FilterSelect } from "@/components/admin/admin-ui";
import { formatDay, ListCard } from "@/components/dashboard/orders-ui";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAdmin } from "@/lib/admin/guard";
import { adminListProducts } from "@/lib/admin/queries";
import { ADMIN_PRODUCT_STATUSES, ADMIN_PRODUCT_TYPES, PRODUCT_TYPE_LABELS, parseProductFilters, type ProductFilters } from "@/lib/admin/sales-rules";
import { withQuery } from "@/lib/orders/params";
import { formatMoney } from "@/lib/products/money";

const PATH = "/admin/products";

// Admin: products of every store (D-104), for reports of copyright or abuse; filters, the price
// buyers pay now and orders per product since D-153.
export default function AdminProductsPage({ searchParams }: PageProps<"/admin/products">) {
  return (
    <>
      <AdminPageTitle title="Products" description="The latest 50 products of all stores. Search by title, or filter by status and type." />
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-lg" />}>
        <ProductsContent searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function ProductsContent({ searchParams }: Pick<PageProps<"/admin/products">, "searchParams">) {
  const [, raw] = await Promise.all([requireAdmin("products"), searchParams]);
  const filters = parseProductFilters(raw);
  const rows = await adminListProducts(filters);
  const href = (change: Partial<ProductFilters>) => {
    const next = { ...filters, ...change };
    return withQuery(PATH, { q: next.q, status: next.status, type: next.type });
  };
  return (
    <div className="flex flex-col gap-4">
      <form action={PATH}>
        {filters.status && <input type="hidden" name="status" value={filters.status} />}
        {filters.type && <input type="hidden" name="type" value={filters.type} />}
        <AdminSearch asFields q={filters.q} placeholder="Product title..." label="Search products" />
      </form>
      <FilterBar clearHref={filters.q || filters.status || filters.type ? PATH : null}>
        <FilterSelect label="Status" current={filters.status} href={(status) => href({ status: status as ProductFilters["status"] })} options={[{ value: undefined, label: "All" }, ...ADMIN_PRODUCT_STATUSES.map((status) => ({ value: status, label: status.charAt(0).toUpperCase() + status.slice(1) }))]} />
        <FilterSelect label="Type" current={filters.type} href={(type) => href({ type: type as ProductFilters["type"] })} options={[{ value: undefined, label: "All" }, ...ADMIN_PRODUCT_TYPES.map((type) => ({ value: type, label: PRODUCT_TYPE_LABELS[type] }))]} />
      </FilterBar>
      {rows.length === 0 ? (
        <EmptyState icon={Package} title="No products found">
          Try another title or clear the filters.
        </EmptyState>
      ) : (
        <ListCard>
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Product</TableHead>
                <TableHead>Store</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Status</TableHead>
                <TableHead numeric>Price</TableHead>
                <TableHead numeric>Orders</TableHead>
                <TableHead>Added</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="max-w-64">
                    {row.status === "published" ? (
                      <Link href={`/@${row.storeSlug}/${row.slug}`} target="_blank" rel="noopener" className="block truncate font-semibold underline-offset-4 hover:underline">
                        {row.title}
                      </Link>
                    ) : (
                      <span className="block truncate font-semibold">{row.title}</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Link href={`/admin/creators/${row.storeId}`} className="text-blue underline underline-offset-4">
                      @{row.storeSlug}
                    </Link>
                  </TableCell>
                  <TableCell className="text-mute">{PRODUCT_TYPE_LABELS[row.type as keyof typeof PRODUCT_TYPE_LABELS] ?? row.type}</TableCell>
                  <TableCell>{row.status === "published" ? <Badge variant="live">Published</Badge> : <Badge variant="draft" className="capitalize">{row.status}</Badge>}</TableCell>
                  <TableCell numeric className="whitespace-nowrap">
                    {row.effectiveCents === 0 ? "Free" : row.currency ? formatMoney(row.effectiveCents, row.currency) : "-"}
                    {row.effectiveCents < row.priceCents && row.currency && (
                      <span className="block text-xs text-mute">
                        <span className="sr-only">Regular price </span>
                        <s>{formatMoney(row.priceCents, row.currency)}</s>
                      </span>
                    )}
                  </TableCell>
                  <TableCell numeric>{row.sold.toLocaleString("en")}</TableCell>
                  <TableCell className="whitespace-nowrap text-mute">{formatDay(row.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </ListCard>
      )}
    </div>
  );
}
