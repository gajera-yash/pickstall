import { LifeBuoy } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

import { AdminPageTitle, FilterLinks } from "@/components/admin/admin-ui";
import { SupportLive } from "@/components/admin/support-live";
import { formatDay, ListCard } from "@/components/dashboard/orders-ui";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAdmin } from "@/lib/admin/guard";
import { withQuery } from "@/lib/orders/params";
import { INBOX_FILTERS, INBOX_FILTER_LABELS, TEAM_STATUS_LABELS, inboxFilterOf, type InboxFilter } from "@/lib/support/rules";
import { adminInbox, teamInboxStamp } from "@/lib/support/store";

const PATH = "/admin/support";

// Support inbox (D-163): creators' help chats. "Needs reply" (oldest first) is the to-do list.
export default function AdminSupportPage({ searchParams }: PageProps<"/admin/support">) {
  return (
    <>
      <AdminPageTitle title="Support" description="Help chats from creators. Reply here: they see it in their dashboard, their bell and by email." />
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-lg" />}>
        <InboxContent searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const STATUS_VARIANT = { open: "soon", answered: "live", closed: "draft" } as const;

async function InboxContent({ searchParams }: Pick<PageProps<"/admin/support">, "searchParams">) {
  const [, raw] = await Promise.all([requireAdmin("support"), searchParams]);
  const filter = inboxFilterOf(raw.status);
  const [{ rows, counts }, stamp] = await Promise.all([adminInbox(filter), teamInboxStamp()]);
  const total = counts.open + counts.answered + counts.closed;
  const countOf = (value: InboxFilter) => (value === "all" ? total : counts[value]);

  return (
    <div className="flex flex-col gap-4">
      <SupportLive stamp={stamp} />
      <FilterLinks
        label="Show"
        current={filter}
        href={(value) => withQuery(PATH, { status: value === "open" ? undefined : value })}
        options={INBOX_FILTERS.map((value) => ({ value, label: `${INBOX_FILTER_LABELS[value]} (${countOf(value).toLocaleString("en")})` }))}
      />
      {rows.length === 0 ? (
        <EmptyState icon={LifeBuoy} title={filter === "open" ? "Nothing waiting" : "No chats here"}>
          {filter === "open" ? "Every creator's question has a reply." : "Pick another filter above."}
        </EmptyState>
      ) : (
        <ListCard>
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Question</TableHead>
                <TableHead>Creator</TableHead>
                <TableHead>State</TableHead>
                <TableHead>Last message</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id} className="relative">
                  <TableCell className="max-w-96">
                    <Link href={`${PATH}/${row.id}`} className="flex flex-col after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-blue">
                      <span className={`truncate ${row.teamUnread > 0 ? "font-bold" : "font-semibold"}`}>{row.subject}</span>
                      {row.teamUnread > 0 && <span className="text-xs text-blue">{row.teamUnread === 1 ? "1 new message" : `${row.teamUnread} new messages`}</span>}
                    </Link>
                  </TableCell>
                  <TableCell className="max-w-56">
                    <span className="block truncate">{row.storeName}</span>
                    {row.storeSlug && <span className="block truncate text-xs text-mute">@{row.storeSlug}</span>}
                  </TableCell>
                  <TableCell>
                    <Badge variant={STATUS_VARIANT[row.status]}>{TEAM_STATUS_LABELS[row.status]}</Badge>
                  </TableCell>
                  <TableCell className="text-sm whitespace-nowrap text-mute">
                    {formatDay(row.lastMessageAt)}
                    <span className="block text-xs">{row.lastFrom === "creator" ? "from the creator" : "from the team"}</span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </ListCard>
      )}
    </div>
  );
}
