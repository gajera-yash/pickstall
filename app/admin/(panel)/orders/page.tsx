import { ReceiptText } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

import { AdminSearch } from "@/components/admin/admin-search";
import { AdminPageTitle, FilterLinks, TestModeNote, moneyList } from "@/components/admin/admin-ui";
import { formatDay, ListCard } from "@/components/dashboard/orders-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAdmin } from "@/lib/admin/guard";
import { adminOrderList } from "@/lib/admin/queries";
import { adminTestMode } from "@/lib/admin/sales";
import { ADMIN_ORDER_MODES, ADMIN_ORDER_PROVIDERS, ADMIN_ORDER_STATUSES, moneyOf, parseOrderFilters, type OrderFilters } from "@/lib/admin/sales-rules";
import { withQuery } from "@/lib/orders/params";
import { formatMoney } from "@/lib/products/money";

const PATH = "/admin/orders";

// Admin: orders of every store, for support (D-104), with filters, totals and a CSV (D-153).
// Refunds stay with the creator's payment account.
export default function AdminOrdersPage({ searchParams }: PageProps<"/admin/orders">) {
  return (
    <>
      <AdminPageTitle title="Orders" description="Orders of all stores, newest first. Search by order id, the buyer's exact email, or product title." />
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-lg" />}>
        <OrdersContent searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const STATUS_VARIANT: Record<string, "live" | "draft" | "danger" | "testMode"> = { paid: "live", pending: "testMode", failed: "draft", refunded: "danger" };
const PROVIDER_LABELS: Record<string, string> = { paypal: "PayPal", stripe: "Stripe", free: "Free", mock: "Mock (dev)" };
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The filters as URL values (without the page cursor). */
function filterQuery(filters: OrderFilters): Record<string, string | undefined> {
  return { q: filters.q, status: filters.status, provider: filters.provider, mode: filters.mode, from: filters.from, to: filters.to };
}

async function OrdersContent({ searchParams }: Pick<PageProps<"/admin/orders">, "searchParams">) {
  const [, raw] = await Promise.all([requireAdmin("orders"), searchParams]);
  const filters = parseOrderFilters(raw);
  const { rows, nextBefore, matched, sales } = await adminOrderList(filters);
  const query = filterQuery(filters);
  const href = (change: Partial<OrderFilters>) => withQuery(PATH, { ...query, ...filterQuery({ ...filters, ...change }) });
  const filtered = Object.values(query).some(Boolean);
  const salesCount = sales.reduce((sum, row) => sum + row.orders, 0);

  return (
    <div className="flex flex-col gap-4">
      {adminTestMode() && <TestModeNote />}
      <form action={PATH} className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
        {filters.status && <input type="hidden" name="status" value={filters.status} />}
        {filters.provider && <input type="hidden" name="provider" value={filters.provider} />}
        {filters.mode && <input type="hidden" name="mode" value={filters.mode} />}
        <AdminSearch asFields q={filters.q} placeholder="Order id, buyer email or product..." label="Search orders" />
        <div className="flex items-end gap-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor="orders-from" className="text-xs text-mute">
              From
            </Label>
            <Input id="orders-from" type="date" name="from" defaultValue={filters.from ?? ""} className="h-10 w-40" />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="orders-to" className="text-xs text-mute">
              To
            </Label>
            <Input id="orders-to" type="date" name="to" defaultValue={filters.to ?? ""} className="h-10 w-40" />
          </div>
          <Button type="submit" variant="secondary" className="h-10">
            Apply
          </Button>
        </div>
      </form>
      <div className="flex flex-col gap-2">
        <FilterLinks label="Status" current={filters.status} href={(status) => href({ status: status as OrderFilters["status"] })} options={[{ value: undefined, label: "All" }, ...ADMIN_ORDER_STATUSES.map((status) => ({ value: status, label: capital(status) }))]} />
        <FilterLinks label="Paid with" current={filters.provider} href={(provider) => href({ provider: provider as OrderFilters["provider"] })} options={[{ value: undefined, label: "All" }, ...ADMIN_ORDER_PROVIDERS.map((provider) => ({ value: provider, label: PROVIDER_LABELS[provider] ?? provider }))]} />
        <FilterLinks label="Money" current={filters.mode} href={(mode) => href({ mode: mode as OrderFilters["mode"] })} options={[{ value: undefined, label: "All" }, ...ADMIN_ORDER_MODES.map((mode) => ({ value: mode, label: mode === "live" ? "Real" : "Test" }))]} />
      </div>

      <section aria-label="Totals for these filters" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface px-4 py-3">
        <p className="text-sm">
          <span className="font-semibold">{matched.toLocaleString("en")}</span> {matched === 1 ? "order" : "orders"}
          <span className="text-mute">
            {" "}
            · {salesCount.toLocaleString("en")} counted {salesCount === 1 ? "sale" : "sales"} · net{" "}
          </span>
          <span className="font-semibold">{moneyList(moneyOf(sales, "netCents"))}</span>
          {moneyOf(sales, "refundedCents").length > 0 && <span className="text-mute"> · refunds {moneyList(moneyOf(sales, "refundedCents"))}</span>}
          {filtered && (
            <>
              {" · "}
              <Link href={PATH} className="font-semibold text-blue underline underline-offset-4">
                Clear filters
              </Link>
            </>
          )}
        </p>
        <Link href={withQuery(`${PATH}/export`, query)} prefetch={false} className="text-sm font-semibold text-blue underline underline-offset-4">
          Download CSV
        </Link>
      </section>

      {rows.length === 0 ? (
        <EmptyState icon={ReceiptText} title="No orders found">
          Check the order id or email, or clear the filters.
        </EmptyState>
      ) : (
        <ListCard>
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Product</TableHead>
                <TableHead>Store</TableHead>
                <TableHead>Buyer</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Paid with</TableHead>
                <TableHead numeric>Total</TableHead>
                <TableHead>Date</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="max-w-60">
                    <span className="block truncate font-semibold">{row.title}</span>
                    <span className="block truncate font-mono text-xs text-mute">{row.id}</span>
                  </TableCell>
                  <TableCell>
                    <Link href={`/admin/creators/${row.storeId}`} className="text-blue underline underline-offset-4">
                      @{row.storeSlug}
                    </Link>
                  </TableCell>
                  <TableCell className="max-w-56 truncate text-mute">{row.buyerEmail}</TableCell>
                  <TableCell>
                    <Badge variant={STATUS_VARIANT[row.status] ?? "draft"} className="capitalize">
                      {row.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-mute">
                    {PROVIDER_LABELS[row.provider] ?? row.provider}
                    {row.test && row.provider !== "free" && (
                      <Badge variant="testMode" className="ml-1.5">
                        Test
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell numeric className="whitespace-nowrap">
                    {row.totalCents === 0 ? "Free" : formatMoney(row.totalCents, row.currency)}
                    {row.refundedCents > 0 && row.refundedCents < row.totalCents && <span className="block text-xs text-mute">{formatMoney(row.refundedCents, row.currency)} refunded</span>}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-mute">{formatDay(row.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </ListCard>
      )}
      {nextBefore && (
        <Button asChild variant="secondary" className="self-center">
          <Link href={withQuery(PATH, { ...query, before: nextBefore })}>Load more</Link>
        </Button>
      )}
    </div>
  );
}
