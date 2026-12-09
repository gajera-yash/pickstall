import { ArrowLeft, UserPlus } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

import { AdminPageTitle } from "@/components/admin/admin-ui";
import { ListCard } from "@/components/dashboard/orders-ui";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAdmin } from "@/lib/admin/guard";
import { topInviters } from "@/lib/referrals/queries";

// Creator invites (D-158): which creators brought the most signups through their /invite/<username>
// link, and how many of those published.
export default function GrowthInvitesPage() {
  return (
    <>
      <Link href="/admin/growth" className="inline-flex min-h-10 items-center gap-1 self-start text-sm font-semibold text-mute hover:text-ink">
        <ArrowLeft aria-hidden="true" className="size-4" />
        All leads
      </Link>
      <AdminPageTitle title="Creator invites" description="Signups through each creator's invite link (pickstall.store/invite/username), most first." />
      <Suspense fallback={<Skeleton className="h-64 w-full rounded-lg" />}>
        <InvitesContent />
      </Suspense>
    </>
  );
}

async function InvitesContent() {
  await requireAdmin("growth");
  const rows = await topInviters(50);
  if (rows.length === 0) {
    return (
      <EmptyState icon={UserPlus} title="No invite signups yet">
        Every creator sees their own invite link on My Store. Ask your early creators to share it.
      </EmptyState>
    );
  }
  return (
    <ListCard>
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Creator</TableHead>
            <TableHead className="text-right">Joined</TableHead>
            <TableHead className="text-right">Published</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.slug}>
              <TableCell>
                <span className="font-semibold">{row.storeName ?? row.slug}</span>
                <span className="block text-xs text-mute">@{row.slug}</span>
              </TableCell>
              <TableCell className="text-right tabular-nums">{row.joined}</TableCell>
              <TableCell className="text-right tabular-nums">{row.published}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </ListCard>
  );
}
