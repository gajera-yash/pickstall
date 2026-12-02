import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { JsonLd } from "@/components/seo/json-ld";
import { StorePage } from "@/components/store/store-page";
import { StorePaused } from "@/components/store/store-paused";
import { APP_NAME } from "@/lib/config";
import { publicEnv } from "@/lib/env";
import { absoluteImageUrl } from "@/lib/media/media";
import { StorePixels } from "@/components/store/store-pixels";
import { StoreView } from "@/components/store/store-activity";
import { VisitSource } from "@/components/store/visit-source";
import { storePageSchema, storePath } from "@/lib/seo/store-schema";
import { findPublicStore, listPublicProducts, reviewsForPage } from "@/lib/stores/public";

// Public store page, served at /@username by a rewrite in next.config.ts (D-010). A draft or unknown
// store is a real 404. The page is rendered per request so a publish or edit shows at once.
export const instant = false;



export async function generateMetadata({ params }: PageProps<"/s/[username]">): Promise<Metadata> {
  const { username } = await params;
  const store = await findPublicStore(username);
  if (!store) return { title: `Not found | ${APP_NAME}`, robots: { index: false } };
  const description = store.bio ?? `Shop ${store.name} on ${APP_NAME}.`;
  const image = absoluteImageUrl(store.avatarUrl, publicEnv.NEXT_PUBLIC_APP_URL);
  return {
    title: `${store.name} | ${APP_NAME}`,
    description,
    alternates: { canonical: storePath(store.slug) },
    openGraph: { title: store.name, description, type: "website", ...(image ? { images: [image] } : {}) },
    twitter: { card: "summary", title: store.name, description },
  };
}

export default async function PublicStorePage({ params }: PageProps<"/s/[username]">) {
  const { username } = await params;
  const store = await findPublicStore(username);
  if (!store) notFound();
  if (!store.isOpen) return <StorePaused storeName={store.name} theme={store.theme} />;
  const products = await listPublicProducts(store.id);
  const reviews = await reviewsForPage(store.id, store.pageBlocks, products.map((product) => product.id));
  return (
    <>
      <StorePage store={{ ...store, reviews }} products={products} />
      <JsonLd data={storePageSchema(store, products)} />
      <VisitSource />
      <StoreView store={store.slug} />
      {store.pixels && <StorePixels storeId={store.id} storeName={store.name} pixels={store.pixels} />}
    </>
  );
}
