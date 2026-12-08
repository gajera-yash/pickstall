import { UserCog } from "lucide-react";
import { Suspense } from "react";

import { AdminPageTitle } from "@/components/admin/admin-ui";
import { AddStaffButton, StaffMenu } from "@/components/admin/team/staff-controls";
import { formatDateTime } from "@/components/dashboard/orders-ui";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireOwner } from "@/lib/admin/guard";
import { ADMIN_SECTION_LABELS, ADMIN_SECTIONS } from "@/lib/admin/permissions";
import { listStaff } from "@/lib/admin/staff";

// Team (D-155): the owner adds staff users with a password and picks the admin sections each one
// may open. Owner only; staff never see this page.
export default function AdminTeamPage() {
  return (
    <>
      <AdminPageTitle title="Team" description="Staff users who can sign in to the admin, and what each one can open." />
      <Suspense fallback={<Skeleton className="h-72 w-full rounded-lg" />}>
        <TeamContent />
      </Suspense>
    </>
  );
}

async function TeamContent() {
  await requireOwner();
  const staff = await listStaff().catch(() => null);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <AddStaffButton />
      </div>
      {staff === null ? (
        <Alert variant="error">
          <AlertDescription>Couldn&apos;t load the team. Refresh the page to try again.</AlertDescription>
        </Alert>
      ) : staff.length === 0 ? (
        <EmptyState icon={UserCog} title="No staff users yet">
          Add one to give someone their own admin sign-in with only the sections they need.
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line bg-surface">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Username</TableHead>
                <TableHead>Can open</TableHead>
                <TableHead className="whitespace-nowrap">Last sign-in</TableHead>
                <TableHead className="text-right">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {staff.map((user) => (
                <TableRow key={user.id}>
                  <TableCell>
                    <span className="font-medium">{user.username}</span>
                    {!user.active && (
                      <Badge variant="danger" className="ml-2">
                        Off
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="min-w-48 text-sm">
                    {user.sections.length === ADMIN_SECTIONS.length ? "Every section" : user.sections.map((section) => ADMIN_SECTION_LABELS[section]).join(", ") || "Nothing yet"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm text-mute">{user.lastSignInAt ? formatDateTime(user.lastSignInAt) : "Never"}</TableCell>
                  <TableCell className="text-right">
                    <StaffMenu id={user.id} username={user.username} sections={user.sections} active={user.active} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <p className="text-sm text-mute">Team is only for you (the owner). Staff can change their own password on their Account page.</p>
    </div>
  );
}
