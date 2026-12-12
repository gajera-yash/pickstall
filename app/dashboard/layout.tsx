import type { Metadata } from "next";
import { headers } from "next/headers";
import { after } from "next/server";
import { Suspense } from "react";

import { Wordmark } from "@/components/brand/wordmark";
import { DashboardNav } from "@/components/dashboard/dashboard-nav";
import { SetupBar } from "@/components/dashboard/setup/setup-bar";
import { SidebarFooter } from "@/components/dashboard/sidebar-footer";
import { TopBar } from "@/components/dashboard/top-bar";
import { TrialBanner } from "@/components/dashboard/trial-banner";
import { Skeleton } from "@/components/ui/skeleton";
import { TourProvider, TourSeed } from "@/components/tours/tour-provider";
import { seenTours } from "@/lib/tours/queries";
import { requireCreator } from "@/lib/auth/guards";
import { EarlyAccessBanner } from "@/components/dashboard/early-access-banner";
import { isPrelaunch } from "@/lib/landing/launch";
import { DASHBOARD_PATH } from "@/lib/auth/post-login";
import { getProfile } from "@/lib/auth/profiles";
import { loadSetupGate } from "@/lib/dashboard/setup-gate";
import { APP_NAME, storeLink } from "@/lib/config";
import { logger } from "@/lib/logger";
import { markStoreActive } from "@/lib/stores/activity";
import { HelpChat } from "@/components/dashboard/help-chat";

export const metadata: Metadata = { title: { default: `Dashboard | ${APP_NAME}`, template: `%s | ${APP_NAME}` }, robots: { index: false } };

// App shell (D-029, reference docs/ui-reference/dashboard.webp): 256px white sidebar with the logo,
// eight sections, the Pro card and the creator; a 64px top bar with search; content uses the full
// width on the --bg-subtle page (founder request, 2026-11-03). Mobile: bottom bar with "More" (D-023, D-028).
export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <TourProvider>
    <div className="flex min-h-dvh flex-1 bg-bg-subtle">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-6 overflow-y-auto border-r border-line bg-surface px-3 py-5 md:flex">
        <Wordmark className="h-10 self-start px-3" priority />
        {/* usePathname() and the setup lock are request data, so the nav streams in behind a boundary. */}
        <Suspense fallback={<Skeleton className="h-96 w-full rounded-lg" />}>
          <NavWithData variant="sidebar" />
        </Suspense>
        <Suspense fallback={<Skeleton className="mt-auto h-48 w-full rounded-lg" />}>
          <SidebarFooterWithData />
        </Suspense>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col pb-24 md:pb-0">
        {/* The account and store are request data, so they stream in behind a boundary. */}
        <Suspense fallback={<TopBarSkeleton />}>
          <TopBarWithData />
        </Suspense>
        <main id="main" className="flex w-full flex-1 flex-col gap-6 px-4 py-6 md:px-6 lg:px-8">
          <Suspense fallback={null}>
            <EarlyAccessWithData />
          </Suspense>
          <Suspense fallback={null}>
            <TrialBannerWithData />
          </Suspense>
          <Suspense fallback={null}>
            <SetupBarWithData />
          </Suspense>
          {children}
        </main>
      </div>

      <Suspense fallback={null}>
        <NavWithData variant="bottom" />
      </Suspense>
      <Suspense fallback={null}>
        <TourData />
      </Suspense>
      {/* The Help button and chat with the Pickstall team (D-163), on every dashboard page. */}
      <Suspense fallback={null}>
        <HelpChat />
      </Suspense>
    </div>
    </TourProvider>
  );
}

// Early access (D-160): until launch day, what an early creator can do now. The session check comes
// first, so the date is the request's, not the build's.
async function EarlyAccessWithData() {
  await requireCreator(DASHBOARD_PATH);
  return isPrelaunch(new Date()) ? <EarlyAccessBanner /> : null;
}

// Tours and "New" dots (D-128): what this creator has seen, and whether setup is done (no tours before).
async function TourData() {
  const { user, store } = await requireCreator(DASHBOARD_PATH);
  // "Last active" for the admin (D-162): written after the response, at most once an hour.
  after(() => markStoreActive(store.id, store.lastActiveAt).catch((error: unknown) => logger.warn("stores.mark_active_failed", { name: error instanceof Error ? error.name : undefined })));
  const [{ unlocked }, seen] = await Promise.all([loadSetupGate(store), seenTours(user.id).catch(() => null)]);
  // If the list can't be read, nothing is shown rather than every tour again.
  if (!seen) return null;
  return <TourSeed seen={seen} enabled={unlocked} />;
}

async function displayNameFor() {
  const { user, store } = await requireCreator(DASHBOARD_PATH);
  const profile = await getProfile(user.id).catch(() => null);
  return { user, store, displayName: profile?.fullName || store.name };
}

async function TopBarWithData() {
  const { user, store, displayName } = await displayNameFor();
  const { unlocked } = await loadSetupGate(store);
  // So the search hint shows the right key from the first paint.
  const mac = /Mac|iPhone|iPad/.test((await headers()).get("user-agent") ?? "");
  return (
    <TopBar
      mac={mac}
      displayName={displayName}
      email={user.email}
      storeUrl={`https://${storeLink(store.slug)}`}
      publicPath={store.isPublished ? `/@${store.slug}` : null}
      locked={!unlocked}
    />
  );
}

// Until setup is done, every section but My Store is locked (D-079); the pages enforce it too.
async function NavWithData({ variant }: { variant: "sidebar" | "bottom" }) {
  const { store } = await requireCreator(DASHBOARD_PATH);
  const { unlocked } = await loadSetupGate(store);
  return <DashboardNav variant={variant} unlocked={unlocked} />;
}

async function TrialBannerWithData() {
  const { store } = await requireCreator(DASHBOARD_PATH);
  return <TrialBanner access={store.access} />;
}

async function SetupBarWithData() {
  const { store } = await requireCreator(DASHBOARD_PATH);
  const { checklist } = await loadSetupGate(store);
  if (!checklist.next) return null;
  return <SetupBar doneCount={checklist.doneCount} requiredCount={checklist.requiredCount} nextLabel={checklist.next.label} />;
}

async function SidebarFooterWithData() {
  const { store, displayName } = await displayNameFor();
  const { unlocked } = await loadSetupGate(store);
  return <SidebarFooter displayName={displayName} access={store.access} storeSetUp={unlocked} />;
}

function TopBarSkeleton() {
  return (
    <div className="flex h-16 items-center gap-3 border-b border-line bg-surface px-4 md:px-6">
      <Skeleton className="h-11 w-full max-w-lg" />
      <Skeleton className="ml-auto size-10 rounded-full" />
    </div>
  );
}
