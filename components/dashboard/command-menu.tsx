"use client";

import { Copy, Package, Palette, Plus, Search, ShoppingBag, UserRound, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { SECTION_ICONS } from "@/components/dashboard/dashboard-nav";
import { canLeaveFor } from "@/components/dashboard/unsaved-changes";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import { DASHBOARD_SECTIONS } from "@/lib/dashboard/nav";
import type { SearchHit, StoreSearchResults } from "@/lib/dashboard/search";
import { searchStoreAction } from "@/lib/dashboard/search-actions";

const GROUP =
  "[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-2 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-mute";
const MIN_SEARCH = 2;

/** What the last finished search was for, and what it found (or why it failed). */
type Found = { query: string; results: StoreSearchResults | null; error: string | null };

/**
 * Search box in the top bar and the ⌘K / Ctrl+K command palette (reference dashboard.webp): jump to
 * any section, run a quick action, or find a product, order or customer of this store.
 */
export function CommandMenu({ storeUrl, mac }: { storeUrl: string; mac: boolean }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const text = query.trim();
  const searching = text.length >= MIN_SEARCH && found?.query !== text;
  const current = text.length >= MIN_SEARCH && found?.query === text ? found : null;

  // Searches a moment after the last key; an answer for older text is ignored.
  useEffect(() => {
    if (!open || text.length < MIN_SEARCH) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const result = await searchStoreAction(text).catch(() => null);
      if (stale) return;
      setFound({ query: text, results: result?.ok ? result.data : null, error: result?.ok ? null : (result?.error ?? "Couldn't search. Try again.") });
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [open, text]);

  // Pages and actions are matched here, because the store results come already matched.
  const matches = (label: string) => label.toLowerCase().includes(text.toLowerCase());

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setQuery("");
      setFound(null);
    }
  };
  const run = (action: () => void) => {
    changeOpen(false);
    action();
  };
  // An open editor with unsaved changes asks first.
  const go = (href: string) => run(() => canLeaveFor(href) && router.push(href));

  const actions: { label: string; icon: LucideIcon; tone: string; onSelect: () => void }[] = [
    { label: "Add a product", icon: Plus, tone: "text-blue", onSelect: () => go("/dashboard/products/new") },
    { label: "Copy my store link", icon: Copy, tone: "text-mute", onSelect: () => run(() => void navigator.clipboard?.writeText(storeUrl)) },
    { label: "Customize store design", icon: Palette, tone: "text-mute", onSelect: () => go("/dashboard/design") },
  ].filter((item) => matches(item.label));
  const sections = DASHBOARD_SECTIONS.filter((section) => matches(section.label));
  const groups: { heading: string; icon: LucideIcon; hits: SearchHit[] }[] = [
    { heading: "Products", icon: Package, hits: current?.results?.products ?? [] },
    { heading: "Orders", icon: ShoppingBag, hits: current?.results?.orders ?? [] },
    { heading: "Customers", icon: UserRound, hits: current?.results?.customers ?? [] },
  ].filter((group) => group.hits.length > 0);

  return (
    <>
      {/* Desktop: a search box. Phones: an icon, because the box would not fit next to the logo. */}
      <Button
        type="button"
        variant="secondary"
        onClick={() => setOpen(true)}
        className="hidden w-full max-w-lg min-w-0 justify-start gap-3 border-line bg-bg-subtle px-3 text-left text-sm font-normal text-mute not-disabled:hover:border-input not-disabled:hover:bg-surface md:flex"
      >
        <Search aria-hidden="true" className="size-5 shrink-0" />
        <span className="flex-1 truncate">Search products, orders, customers...</span>
        <Kbd className="shrink-0 bg-surface">{mac ? "⌘" : "Ctrl"} K</Kbd>
      </Button>
      <Button type="button" variant="ghost" size="icon" aria-label="Search" onClick={() => setOpen(true)} className="rounded-full md:hidden">
        <Search aria-hidden="true" />
      </Button>

      <Dialog open={open} onOpenChange={changeOpen}>
        <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-xl sm:p-0 [&>button:last-child]:hidden">
          <DialogTitle className="sr-only">Search</DialogTitle>
          <DialogDescription className="sr-only">Find a product, order or customer, jump to a page or run a quick action.</DialogDescription>
          <Command loop shouldFilter={false}>
            <CommandInput value={query} onValueChange={setQuery} maxLength={80} placeholder="Search products, orders, customers..." aria-label="Search products, orders, customers, pages and actions" className="text-base" />
            <CommandList className="max-h-[min(60dvh,26rem)]">
              {!searching && !current?.error && <CommandEmpty>Nothing found for &ldquo;{text}&rdquo;.</CommandEmpty>}
              {groups.map(({ heading, icon: Icon, hits }) => (
                <CommandGroup key={heading} heading={heading} className={GROUP}>
                  {hits.map((hit) => (
                    <CommandItem key={hit.id} value={`${heading} ${hit.id}`} onSelect={() => go(hit.href)}>
                      <Icon aria-hidden="true" className="size-5 shrink-0 text-mute" />
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate">{hit.title}</span>
                        <span className="truncate text-xs text-mute">{hit.detail}</span>
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ))}
              {(searching || current?.error) && (
                <p role={current?.error ? "alert" : "status"} className={current?.error ? "px-4 py-3 text-sm text-danger" : "px-4 py-3 text-sm text-mute"}>
                  {current?.error ?? "Searching your store..."}
                </p>
              )}
              {actions.length > 0 && (
                <CommandGroup heading="Quick actions" className={GROUP}>
                  {actions.map(({ label, icon: Icon, tone, onSelect }) => (
                    <CommandItem key={label} value={label} onSelect={onSelect}>
                      <Icon aria-hidden="true" className={`size-5 ${tone}`} />
                      {label}
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {sections.length > 0 && (
                <CommandGroup heading="Go to" className={GROUP}>
                  {sections.map((section) => {
                    const Icon = SECTION_ICONS[section.id];
                    return (
                      <CommandItem key={section.id} value={`go ${section.label}`} onSelect={() => go(section.href)}>
                        <Icon aria-hidden="true" className="size-5 text-mute" />
                        {section.label}
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              )}
            </CommandList>
          </Command>
        </DialogContent>
      </Dialog>
    </>
  );
}
