"use client";

import { Check, ChevronDown } from "lucide-react";
import Link from "next/link";

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export type FilterMenuOption = { label: string; href: string; active: boolean };

/**
 * One admin filter as a compact dropdown: "Plan: All". A chosen filter (not the first, default
 * option) is tinted so the active filters stand out. Every option is a plain link, so the URL stays
 * shareable (D-153).
 */
export function FilterMenu({ label, options }: { label: string; options: FilterMenuOption[] }) {
  const current = options.find((option) => option.active) ?? options[0];
  const isDefault = !current || current === options[0];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          "inline-flex h-9 max-w-full items-center gap-1.5 rounded-md border px-3 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-blue focus-visible:outline-none data-[state=open]:border-blue",
          isDefault ? "border-line bg-surface text-ink hover:bg-bg-subtle" : "border-blue bg-blue-soft text-ink",
        )}
      >
        <span className="text-mute">{label}:</span>
        <span className="truncate font-semibold">{current?.label}</span>
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-mute" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-48">
        <DropdownMenuLabel className="text-xs font-semibold tracking-wide text-mute uppercase">{label}</DropdownMenuLabel>
        {options.map((option) => (
          <DropdownMenuItem key={option.href} asChild>
            <Link href={option.href} aria-current={option.active ? "true" : undefined} className="flex items-center justify-between gap-3">
              <span className={cn(option.active && "font-semibold")}>{option.label}</span>
              {option.active && <Check aria-hidden="true" className="size-4 text-blue" />}
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
