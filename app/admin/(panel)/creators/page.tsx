import { Users } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

import { AdminSearch } from "@/components/admin/admin-search";
import { AdminPageTitle, FilterLinks, PlanBadge, moneyList } from "@/components/admin/admin-ui";
import { formatDay, ListCard } from "@/components/dashboard/orders-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAdmin } from "@/lib/admin/guard";
import { adminCreatorList } from "@/lib/admin/queries";
import { CREATOR_STATES, CREATOR_STATE_LABELS, parseCreatorFilters, type CreatorFilters } from "@/lib/admin/sales-rules";
import { withQuery } from "@/lib/orders/params";

const PATH = "/admin/creators";

// Admin: every creator's store (D-104), with filters, sorting and sales per store (D-153).
export default function AdminCreatorsPage({ searchParams }: PageProps<"/admin/creators">) {
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <AdminPageTitle title="Creators" description="Every store. Search by store name, username or the owner's exact email. Sales are after refunds." />
        <Link href="/admin/creators/export" prefetch={false} className="text-sm font-semibold text-blue underline underline-offset-4">
          Download CSV
        </Link>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-lg" />}>
        <CreatorsContent searchParams={searchParams} />
      </Suspense>
    </>
  );
}

/** The list URL with these filters (page 1 unless given). */
function creatorsHref(filters: CreatorFilters, change: Partial<CreatorFilters>): string {
  const next = { ...filters, page: 1, ...change };
  return withQuery(PATH, { q: next.q, state: next.state, live: next.live, sort: next.sort === "newest" ? undefined : next.sort, page: next.page > 1 ? String(next.page) : undefined });
}

async function CreatorsContent({ searchParams }: Pick<PageProps<"/admin/creators">, "searchParams">) {
  const [, raw] = await Promise.all([requireAdmin("creators"), searchParams]);
  const filters = parseCreatorFilters(raw);
  const { rows, total, hasMore } = await adminCreatorList(filters);
  const filtered = Boolean(filters.q || filters.state || filters.live);
  return (
    <div className="flex flex-col gap-4">
      <form action={PATH} className="flex flex-col gap-2">
        {/* The search keeps the other filters. */}
        {filters.state && <input type="hidden" name="state" value={filters.state} />}
        {filters.live && <input type="hidden" name="live" value={filters.live} />}
        {filters.sort !== "newest" && <input type="hidden" name="sort" value={filters.sort} />}
        <AdminSearch asFields q={filters.q} placeholder="Store name, username or owner email..." label="Search creators" />
      </form>
      <div className="flex flex-col gap-2">
        <FilterLinks label="Plan" current={filters.state} href={(state) => creatorsHref(filters, { state: state as CreatorFilters["state"] })} options={[{ value: undefined, label: "All" }, ...CREATOR_STATES.map((state) => ({ value: state, label: CREATOR_STATE_LABELS[state] }))]} />
        <FilterLinks
          label="Store"
          current={filters.live}
          href={(live) => creatorsHref(filters, { live: live as CreatorFilters["live"] })}
          options={[
            { value: undefined, label: "All" },
            { value: "live", label: "Live" },
            { value: "draft", label: "Draft" },
          ]}
        />
        <FilterLinks
          label="Sort"
          current={filters.sort}
          href={(sort) => creatorsHref(filters, { sort: sort as CreatorFilters["sort"] })}
          options={[
            { value: "newest", label: "Newest" },
            { value: "sales", label: "Most sales" },
          ]}
        />
      </div>
      <p className="text-sm text-mute" aria-live="polite">
        {total.toLocaleString("en")} {total === 1 ? "store" : "stores"}
        {filtered && (
          <>
            {" · "}
            <Link href={PATH} className="font-semibold text-blue underline underline-offset-4">
              Clear filters
            </Link>
          </>
        )}
      </p>
      {rows.length === 0 ? (
        <EmptyState icon={Users} title="No creators found">
          Try another search or filter.
        </EmptyState>
      ) : (
        <ListCard>
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Store</TableHead>
                <TableHead>Owner</TableHead>
                <TableHead>Plan</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Net sales</TableHead>
                <TableHead className="text-right">Sales</TableHead>
                <TableHead className="text-right">Products</TableHead>
                <TableHead>Payments</TableHead>
                <TableHead>Joined</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id} className="relative">
                  <TableCell className="max-w-64">
                    <Link href={`${PATH}/${row.id}`} className="flex flex-col after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-blue">
                      <span className="truncate font-semibold">{row.name}</span>
                      <span className="truncate text-xs text-mute">@{row.slug}</span>
                    </Link>
                  </TableCell>
                  <TableCell className="max-w-56 truncate text-mute">{row.ownerEmail || "-"}</TableCell>
                  <TableCell>
                    <PlanBadge access={row.access} />
                  </TableCell>
                  <TableCell>{row.isPublished ? <Badge variant="live">Live</Badge> : <Badge variant="draft">Draft</Badge>}</TableCell>
                  <TableCell numeric className="whitespace-nowrap">
                    {moneyList(row.sales)}
                    {row.refunds.length > 0 && <span className="block text-xs text-mute">{moneyList(row.refunds)} refunded</span>}
                  </TableCell>
                  <TableCell numeric>{row.orders.toLocaleString("en")}</TableCell>
                  <TableCell numeric>{row.products.toLocaleString("en")}</TableCell>
                  <TableCell>{row.stripeConnected ? <Badge variant="live">Connected</Badge> : <Badge variant="draft">No</Badge>}</TableCell>
                  <TableCell className="whitespace-nowrap text-mute">{formatDay(row.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </ListCard>
      )}
      {(filters.page > 1 || hasMore) && (
        <nav aria-label="Pages" className="flex items-center justify-center gap-2">
          {filters.page > 1 && (
            <Button asChild variant="secondary">
              <Link href={creatorsHref(filters, { page: filters.page - 1 })}>Previous</Link>
            </Button>
          )}
          <span className="text-sm text-mute">Page {filters.page}</span>
          {hasMore && (
            <Button asChild variant="secondary">
              <Link href={creatorsHref(filters, { page: filters.page + 1 })}>Next</Link>
            </Button>
          )}
        </nav>
      )}
    </div>
  );
}
