import { Suspense } from "react";

import { AdminPageTitle } from "@/components/admin/admin-ui";
import { OwnPasswordForm } from "@/components/admin/team/own-password-form";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAdmin } from "@/lib/admin/guard";
import { ADMIN_SECTION_LABELS } from "@/lib/admin/permissions";

// Admin account (D-109, staff D-155): the owner's username and password live in the server
// environment; a staff user sees their sections and changes their own password here.
export default function AdminAccountPage() {
  return (
    <>
      <AdminPageTitle title="Account" description="Your admin sign-in." />
      <Suspense fallback={<Skeleton className="h-40 w-full max-w-xl rounded-lg" />}>
        <AccountContent />
      </Suspense>
    </>
  );
}

async function AccountContent() {
  const admin = await requireAdmin();
  if (admin.role === "staff") {
    return (
      <div className="flex max-w-xl flex-col gap-6">
        <div className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-4 text-sm sm:p-6">
          <p>
            Signed in as <span className="font-semibold">{admin.username}</span> (staff). Sessions last 8 hours.
          </p>
          <p className="text-mute">
            You can open: {admin.sections.length > 0 ? admin.sections.map((section) => ADMIN_SECTION_LABELS[section]).join(", ") : "nothing yet"}. Ask the owner if you need more.
          </p>
        </div>
        <section className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-4 sm:p-6" aria-labelledby="own-password-title">
          <h2 id="own-password-title" className="font-display text-h4">
            Change your password
          </h2>
          <OwnPasswordForm />
        </section>
      </div>
    );
  }
  return (
    <div className="flex max-w-xl flex-col gap-3 rounded-lg border border-line bg-surface p-4 text-sm sm:p-6">
      <p>
        Signed in as <span className="font-semibold">{admin.username}</span> (owner). Sessions last 8 hours.
      </p>
      <p className="text-mute">
        To change the username or password, edit <code className="font-mono">ADMIN_USERNAME</code> and <code className="font-mono">ADMIN_PASSWORD</code> in Vercel (Settings, Environment
        Variables) and redeploy. Your sessions are signed out when they change. Staff users are managed on the Team page.
      </p>
    </div>
  );
}
