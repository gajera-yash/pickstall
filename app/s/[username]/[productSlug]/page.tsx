import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { JsonLd } from "@/components/seo/json-ld";
import { ProductPage } from "@/components/store/product-page";
import { StorePaused } from "@/components/store/store-paused";
import { APP_NAME } from "@/lib/config";
import { publicEnv } from "@/lib/env";
import { absoluteImageUrl } from "@/lib/media/media";
import { canBuy, loadCheckoutContext } from "@/lib/orders/queries";
import { StorePixels } from "@/components/store/store-pixels";
import { StoreView } from "@/components/store/store-activity";
import { VisitSource } from "@/components/store/visit-source";
import { pixelValue } from "@/lib/pixels/rules";
import { priceDecimals } from "@/lib/products/money";
import { payableCents } from "@/lib/products/pricing";
import { listProductReviews } from "@/lib/reviews/public";
import { productPageSchema, storePath } from "@/lib/seo/store-schema";
import { resolveTheme } from "@/components/store/store-theme";
import { findPublicCurriculum, findPublicProduct, findPublicStore, listPublicProducts, reviewsForPage } from "@/lib/stores/public";

// Public product page at /@username/product-slug (rewrite in next.config.ts). Only a published
// product of a published store is shown; anything else is a real 404.
export const instant = false;



export async function generateMetadata({ params }: PageProps<"/s/[username]/[productSlug]">): Promise<Metadata> {
  const { username, productSlug } = await params;
  const store = await findPublicStore(username);
  const product = store ? await findPublicProduct(store.id, productSlug) : null;
  if (!store || !product) return { title: `Not found | ${APP_NAME}`, robots: { index: false } };
  const description = product.description?.slice(0, 160) ?? `${product.title} by ${store.name}`;
  const image = absoluteImageUrl(product.coverUrl, publicEnv.NEXT_PUBLIC_APP_URL);
  return {
    title: `${product.title} by ${store.name} | ${APP_NAME}`,
    description,
    alternates: { canonical: storePath(store.slug, product.slug) },
    openGraph: { title: product.title, description, type: "website", ...(image ? { images: [image] } : {}) },
    twitter: { card: image ? "summary_large_image" : "summary", title: product.title, description },
  };
}

export default async function PublicProductPage({ params }: PageProps<"/s/[username]/[productSlug]">) {
  const { username, productSlug } = await params;
  const store = await findPublicStore(username);
  if (!store) notFound();
  if (!store.isOpen) return <StorePaused storeName={store.name} theme={store.theme} />;
  const product = await findPublicProduct(store.id, productSlug);
  if (!product) notFound();
  const [context, curriculum, reviews] = await Promise.all([
    loadCheckoutContext(username, productSlug),
    product.type === "course" ? findPublicCurriculum(store.id, product.id) : null,
    listProductReviews(store.id, product.id).catch(() => []),
  ]);
  const buyable = context ? canBuy(context) : false;
  // The Website header's menu needs the store's products and its Reviews section's reviews (D-149).
  const website = resolveTheme(store.theme).preset.layout === "website";
  const storeProducts = website ? await listPublicProducts(store.id).catch(() => []) : [];
  const storeReviews = website ? await reviewsForPage(store.id, store.pageBlocks, storeProducts.map((item) => item.id)) : [];
  return (
    <>
      <ProductPage store={{ ...store, reviews: storeReviews }} product={product} buyable={buyable} curriculum={curriculum} reviews={reviews} storeProducts={storeProducts} />
      <JsonLd data={productPageSchema(store, product, { buyable, rating: product.rating })} />
      <VisitSource />
      <StoreView store={store.slug} product={product.slug} />
      {store.pixels && (
        <StorePixels
          storeId={store.id}
          storeName={store.name}
          pixels={store.pixels}
          event={{ kind: "view_content", contentId: product.id, value: pixelValue(payableCents(product), priceDecimals(store.currency)), currency: store.currency }}
        />
      )}
    </>
  );
}
