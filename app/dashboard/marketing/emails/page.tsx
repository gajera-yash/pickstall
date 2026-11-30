import type { Metadata } from "next";
import { Suspense } from "react";

import { EmailLookSettings } from "@/components/dashboard/email-look-settings";
import { PostalAddressForm } from "@/components/dashboard/postal-address-form";
import { PageHeader } from "@/components/dashboard/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUnlockedCreator } from "@/lib/dashboard/setup-gate";
import { findPostalAddress } from "@/lib/postal-address/queries";
import { findEmailLook } from "@/lib/stores/queries";

export const metadata: Metadata = { title: "Email design" };

// Email design (D-124) on its own page (D-129).
export default function EmailDesignPage() {
  return (
    <>
      <PageHeader title="Email design" description="One look for every email you send, and the postal address your marketing emails show." />
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-lg" />}>
        <EmailDesignContent />
      </Suspense>
    </>
  );
}

async function EmailDesignContent() {
  const { user, store } = await requireUnlockedCreator("/dashboard/marketing/emails");
  // Not caught: an empty address form after a failed read could overwrite the saved address.
  const [emailLook, address] = await Promise.all([findEmailLook(user.id).catch(() => null), findPostalAddress(store.id)]);
  return (
    <div className="flex flex-col gap-6">
      <PostalAddressForm initial={address} />
      <EmailLookSettings initial={emailLook} accent={store.theme.accent} storeName={store.name} />
    </div>
  );
}
