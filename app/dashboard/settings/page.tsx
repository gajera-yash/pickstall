import type { Metadata } from "next";
import { Suspense } from "react";

import { StoreLinkCard } from "@/components/dashboard/store-link-card";
import { StoreSetupForm } from "@/components/dashboard/store-setup-form";
import { UsernameCard } from "@/components/dashboard/username-card";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUnlockedCreator } from "@/lib/dashboard/setup-gate";
import { storeLink } from "@/lib/config";
import { publishedInStoreOrder } from "@/lib/dashboard/store-preview";
import { providerCurrencies } from "@/lib/payments/paypal-config";
import { listProducts } from "@/lib/products/queries";
import { isCurrencyLocked } from "@/lib/stores/currency-lock";

export const metadata: Metadata = { title: "Settings" };

// Settings > Store (PRD F8, D-028, D-045): publish status and link, username with Change, then the
// profile editor with a live preview.
export default function StoreSettingsPage() {
  return (
    <Suspense fallback={<StoreSettingsSkeleton />}>
      <StoreSettingsContent />
    </Suspense>
  );
}

async function StoreSettingsContent() {
  const { store } = await requireUnlockedCreator("/dashboard/settings");
  const [currencyLocked, products] = await Promise.all([isCurrencyLocked(store.id).catch(() => true), listProducts(store.id).catch(() => [])]);
  return (
    <>
      <StoreLinkCard link={storeLink(store.slug)} isPublished={store.isPublished} showCustomize={false} title="Store status" />
      {/* Its own form, outside the profile form (forms must not nest, even through a portal). */}
      <UsernameCard username={store.slug} />
      <StoreSetupForm
          allowedCurrencies={providerCurrencies()}
        slug={store.slug}
        theme={store.theme}
        currencyLocked={currencyLocked}
        products={publishedInStoreOrder(products).map(({ _id, title, coverUrl, buttonText, priceCents, salePriceCents }) => ({ id: _id, title, coverUrl, buttonText, priceCents, salePriceCents: salePriceCents ?? null }))}
        initial={{
          name: store.name,
          bio: store.bio ?? "",
          avatarUrl: store.avatarUrl ?? "",
          currency: store.currency,
          socialLinks: store.socialLinks,
        }}
      />
    </>
  );
}

function StoreSettingsSkeleton() {
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-6">
      <span className="sr-only">Loading your store</span>
      <Skeleton className="h-36 w-full rounded-lg" />
      <Skeleton className="h-80 w-full rounded-lg" />
      <Skeleton className="h-48 w-full rounded-lg" />
    </div>
  );
}
