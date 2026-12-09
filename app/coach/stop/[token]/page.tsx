import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { AuthHeading, AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { APP_NAME } from "@/lib/config";
import { findStopLink } from "@/lib/marketing/activation/coach";

export const metadata: Metadata = { title: `Setup tips | ${APP_NAME}`, robots: { index: false, follow: false } };

// The footer link of setup nudges (D-157). Opening the link changes nothing (mail scanners open
// links); the button below stops the tips. Shows only the store name, never the email address.
export default function CoachStopPage({ params, searchParams }: PageProps<"/coach/stop/[token]">) {
  return (
    <AuthShell>
      <Suspense fallback={<Skeleton className="h-32 w-full rounded-lg" />}>
        <StopContent params={params} searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

async function StopContent({ params, searchParams }: Pick<PageProps<"/coach/stop/[token]">, "params" | "searchParams">) {
  await connection();
  const [{ token }, query] = await Promise.all([params, searchParams]);
  const found = await findStopLink(token).catch(() => null);

  if (!found) {
    return (
      <>
        <AuthHeading>Link not found</AuthHeading>
        <p className="text-center text-mute">This link doesn&apos;t work any more. Reply to the email and we&apos;ll stop the tips by hand.</p>
      </>
    );
  }

  if (found.stopped || query.done === "1") {
    return (
      <>
        <AuthHeading>No more setup tips</AuthHeading>
        <p className="text-center text-mute">We won&apos;t send more setup tips for {found.storeName}. Emails about your account and your sales still arrive.</p>
      </>
    );
  }

  return (
    <>
      <AuthHeading>Stop setup tips for {found.storeName}?</AuthHeading>
      <p className="text-center text-mute">You&apos;ll stop getting emails with help setting up your store. Emails about your account and your sales still arrive.</p>
      <form method="post" action={`/api/coach/stop/${token}`} className="flex flex-col">
        <input type="hidden" name="from" value="page" />
        <Button type="submit" size="lg">
          Stop setup tips
        </Button>
      </form>
    </>
  );
}
