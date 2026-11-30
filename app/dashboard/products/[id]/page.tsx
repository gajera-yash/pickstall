import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { can } from "@/lib/plans/access";
import { Suspense } from "react";

import { CoachingEditor, type EditorCoaching } from "@/components/dashboard/coaching-editor";
import { CourseEditor, type EditorCourse } from "@/components/dashboard/course-editor";
import { ProductEditor, type EditorProduct } from "@/components/dashboard/product-editor";
import { Skeleton } from "@/components/ui/skeleton";
import { requireCreator } from "@/lib/auth/guards";
import { listBumpCandidates } from "@/lib/bumps/queries";
import { defaultCoachingSettings } from "@/lib/coaching/settings";
import { storeLink } from "@/lib/config";
import { loadCurriculum } from "@/lib/courses/curriculum";
import { loadSetupGate } from "@/lib/dashboard/setup-gate";
import { findProductFile } from "@/lib/files/product-files";
import { fileStorageAvailable } from "@/lib/files/storage";
import { centsToInput } from "@/lib/products/money";
import { docFromPlainText } from "@/lib/products/rich-text";
import { paymentsReady } from "@/lib/products/publish";
import { findProduct, isUnnamedDraft } from "@/lib/products/queries";
import { productIdInput } from "@/lib/products/schemas";
import { bunnyConfig } from "@/lib/video/bunny";

export const metadata: Metadata = { title: "Product" };

// Product editor (R3), the course editor for a course (D-054) or the coaching editor (D-081). The product is looked up with the session owner's store id, so another
// creator's product id shows the same 404 as one that does not exist.
export default function ProductEditorPage({ params }: PageProps<"/dashboard/products/[id]">) {
  return (
    <Suspense fallback={<EditorSkeleton />}>
      <EditorContent params={params} />
    </Suspense>
  );
}

async function EditorContent({ params }: Pick<PageProps<"/dashboard/products/[id]">, "params">) {
  const { id } = await params;
  const { store } = await requireCreator(`/dashboard/products/${id}`);
  const fileUploadReady = fileStorageAvailable();
  if (!productIdInput.safeParse(id).success) notFound();

  const product = await findProduct(store.id, id);
  if (!product) notFound();
  // A product that has never been named is fresh from "Create": it opens on step 1 with no steps checked.
  const isNew = isUnnamedDraft(product);
  // Order bump (D-089): its saved settings and the store's products that can be offered.
  const bump = {
    initial: {
      enabled: Boolean(product.bump),
      productId: product.bump?.productId ?? "",
      price: product.bump ? centsToInput(product.bump.priceCents, store.currency) : "",
      headline: product.bump?.headline ?? "",
    },
    candidates: await listBumpCandidates(store.id, product._id).catch(() => []),
  };
  // Upsell after purchase (D-099): offered with the same candidates as the bump; Pro.
  const upsell = {
    initial: {
      enabled: Boolean(product.upsell),
      productId: product.upsell?.productId ?? "",
      price: product.upsell ? centsToInput(product.upsell.priceCents, store.currency) : "",
      headline: product.upsell?.headline ?? "",
    },
    // Downsell (D-115): offered when the buyer declines the upsell.
    downsell: {
      enabled: Boolean(product.downsell),
      productId: product.downsell?.productId ?? "",
      price: product.downsell ? centsToInput(product.downsell.priceCents, store.currency) : "",
      headline: product.downsell?.headline ?? "",
    },
    locked: !can(store.access, "upsells"),
  };

  if (product.type === "coaching") {
    const settings = product.coaching ?? defaultCoachingSettings();
    const coaching: EditorCoaching = {
      id: product._id,
      status: product.status,
      title: product.title,
      descriptionDoc: product.descriptionDoc ?? docFromPlainText(product.description),
      coverUrl: product.coverUrl ?? "",
      durationMinutes: settings.durationMinutes,
      timeZone: settings.timeZone ?? "",
      weekly: settings.weekly,
      bufferMinutes: settings.bufferMinutes,
      minNoticeHours: settings.minNoticeHours,
      bookingWindowDays: settings.bookingWindowDays,
      meeting: settings.meetingUrl ? "link" : "later",
      meetingUrl: settings.meetingUrl ?? "",
      pricing: product.priceCents > 0 ? "paid" : "free",
      price: product.priceCents > 0 ? centsToInput(product.priceCents, store.currency) : "",
      discountOn: product.salePriceCents != null,
      salePrice: centsToInput(product.salePriceCents ?? null, store.currency),
    };
    return <CoachingEditor initial={coaching} currency={store.currency} paymentsOk={paymentsReady(store)} isNew={isNew} bump={bump} upsell={upsell} />;
  }

  if (product.type === "course") {
    const course: EditorCourse = {
      id: product._id,
      status: product.status,
      title: product.title,
      descriptionDoc: product.descriptionDoc ?? docFromPlainText(product.description),
      coverUrl: product.coverUrl ?? "",
      category: product.course?.category ?? "",
      tags: product.course?.tags ?? [],
      pricing: product.priceCents > 0 ? "paid" : "free",
      price: product.priceCents > 0 ? centsToInput(product.priceCents, store.currency) : "",
      discountOn: product.salePriceCents != null,
      salePrice: centsToInput(product.salePriceCents ?? null, store.currency),
      access: product.course?.accessDays ? "days" : "lifetime",
      accessDays: product.course?.accessDays ? String(product.course.accessDays) : "",
      drip: product.course?.drip ?? false,
      certificate: product.course?.certificate ?? false,
      // Courses saved before D-078 may have no afterPurchase yet.
      emailSubject: product.afterPurchase?.emailSubject ?? "",
      emailBody: product.afterPurchase?.emailBody ?? "",
    };
    const curriculum = (await loadCurriculum(store.id, product._id)) ?? { modules: [] };
    return <CourseEditor initial={course} currency={store.currency} paymentsOk={paymentsReady(store)} isNew={isNew} curriculum={curriculum} videoUploadReady={bunnyConfig() !== null} fileUploadReady={fileUploadReady} bump={bump} upsell={upsell} />;
  }

  const initial: EditorProduct = {
    id: product._id,
    status: product.status,
    title: product.title,
    slug: product.slug,
    // Products saved before D-049 open with their plain description as paragraphs.
    descriptionDoc: product.descriptionDoc ?? docFromPlainText(product.description),
    coverUrl: product.coverUrl ?? "",
    externalUrl: product.externalUrl ?? "",
    // Products saved before D-050 deliver a link.
    deliveryType: fileUploadReady || product.fileId ? (product.deliveryType ?? "link") : "link",
    file: await findProductFile(store.id, product.fileId).catch(() => null),
    price: centsToInput(product.priceCents, store.currency),
    discountOn: product.salePriceCents != null,
    salePrice: centsToInput(product.salePriceCents ?? null, store.currency),
    buttonText: product.buttonText ?? "",
    downloadLimit: product.downloadLimit ? String(product.downloadLimit) : "",
    headline: product.checkout.headline ?? "",
    askPhone: product.checkout.askPhone,
    questions: product.checkout.questions,
    thankYou: product.afterPurchase.thankYou ?? "",
    redirectUrl: product.afterPurchase.redirectUrl ?? "",
    emailSubject: product.afterPurchase.emailSubject ?? "",
    emailBody: product.afterPurchase.emailBody ?? "",
  };

  // While setup still locks the dashboard (D-079), publishing goes back to setup, not the locked products list.
  const { unlocked } = await loadSetupGate(store);
  return <ProductEditor initial={initial} currency={store.currency} storeLink={storeLink(store.slug)} paymentsOk={paymentsReady(store)} isNew={isNew} fileUploadReady={fileUploadReady} bump={bump} upsell={upsell} leadMagnet={product.type === "lead_magnet"} setupLocked={!unlocked} licenseEnabled={product.license?.enabled ?? false} />;
}

function EditorSkeleton() {
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-6">
      <span className="sr-only">Loading your product</span>
      <Skeleton className="h-10 w-72" />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Skeleton className="h-[560px] w-full rounded-lg" />
        <Skeleton className="hidden h-96 w-full rounded-lg xl:block" />
      </div>
    </div>
  );
}
