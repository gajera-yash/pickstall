"use client";

import { BarChart3, Link2, Package, Palette, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { MY_STORE_TABS, type MyStoreTab } from "@/lib/dashboard/nav";

export type { MyStoreTab };

type Props = { products: ReactNode; links: ReactNode; analytics: ReactNode; productCount: number };

/**
 * My Store tabs (reference docs/ui-reference/dashboard.webp): Products, Store design, Links and
 * Analytics, with product search and "Add product" on the right. The open tab follows `?tab=`, so a
 * link can open a tab directly, also while My Store is already open ("Customize design"); switching
 * does not reload.
 */
export function MyStoreTabs({ products, links, analytics, productCount }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const fromUrl = searchParams.get("tab");
  // Store design moved to its own page (D-125); old links with ?tab=design go there.
  useEffect(() => {
    if (fromUrl === "design") router.replace("/dashboard/design");
  }, [fromUrl, router]);
  // No ?tab= means Products: the URL alone decides.
  const urlTab: MyStoreTab = fromUrl !== null && (MY_STORE_TABS as readonly string[]).includes(fromUrl) ? (fromUrl as MyStoreTab) : "products";
  const [tab, setTab] = useState<MyStoreTab>(urlTab);
  // A link to another ?tab= while this page is open switches the tab (state adjusted while rendering).
  const [seenUrlTab, setSeenUrlTab] = useState(urlTab);
  if (urlTab !== seenUrlTab) {
    setSeenUrlTab(urlTab);
    setTab(urlTab);
  }
  const remember = (value: string) => {
    setTab(value as MyStoreTab);
    const url = new URL(window.location.href);
    if (value === "products") url.searchParams.delete("tab");
    else url.searchParams.set("tab", value);
    window.history.replaceState(window.history.state, "", url);
  };

  return (
    <Tabs id="my-store-tabs" value={tab} onValueChange={remember} className="@container scroll-mt-24 gap-0 overflow-hidden rounded-xl border border-line bg-surface">
      {/* One row only when the tabs and the buttons both fit; narrower, the buttons covered a tab (QA #60). */}
      <div className="flex flex-col border-b border-line px-4 sm:px-6 @5xl:h-14 @5xl:flex-row @5xl:items-center @5xl:justify-between">
        <TabsList aria-label="My Store" className="border-b-0 @5xl:h-full">
          <TabsTrigger value="products" className="@5xl:h-full">
            <Package aria-hidden="true" />
            Products
          </TabsTrigger>
          <TabsTrigger value="links" className="@5xl:h-full">
            <Link2 aria-hidden="true" />
            Links
          </TabsTrigger>
          <TabsTrigger value="analytics" className="@5xl:h-full">
            <BarChart3 aria-hidden="true" />
            Analytics
          </TabsTrigger>
        </TabsList>
        <div className="flex items-center gap-2.5 py-3 @5xl:py-0">
          <Button asChild variant="secondary" size="sm" className="h-9 shrink-0 gap-1.5 px-3.5">
            <Link href="/dashboard/design">
              <Palette aria-hidden="true" className="size-4" />
              Store design
            </Link>
          </Button>
          <InputGroup className="h-9 min-w-0 flex-1 sm:w-60 @5xl:w-56 @5xl:flex-none">
            <InputGroupInput
              type="search"
              aria-label="Search products"
              placeholder="Search products..."
              disabled={productCount === 0}
              title={productCount === 0 ? "Add a product first" : undefined}
              className="text-sm"
            />
            <InputGroupAddon align="inline-start" className="pl-3 pr-0">
              <Search aria-hidden="true" className="size-4 text-mute" />
            </InputGroupAddon>
          </InputGroup>
          <Button asChild size="sm" className="h-9 shrink-0 gap-1.5 px-3.5">
            <Link href="/dashboard/products/new">
              <Plus aria-hidden="true" className="size-4" />
              Add product
            </Link>
          </Button>
        </div>
      </div>
      <div className="p-5 sm:p-6">
        <TabsContent value="products">{products}</TabsContent>
        <TabsContent value="links">{links}</TabsContent>
        <TabsContent value="analytics">{analytics}</TabsContent>
      </div>
    </Tabs>
  );
}
