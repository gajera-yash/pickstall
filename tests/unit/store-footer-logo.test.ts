import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// D-151: the "Powered by" logo stays visible on dark store footers.

vi.mock("server-only", () => ({}));
vi.mock("@/components/store/fonts", () => {
  const font = (name: string) => ({ className: `font-${name}-var`, cssVar: `var(--font-store-${name})` });
  return { storeSerif: { variable: "font-store-serif-var" }, STORE_FONTS: { sans: { className: "", cssVar: null }, serif: font("serif"), playfair: font("playfair"), grotesk: font("grotesk"), poppins: font("poppins"), mono: font("mono") } };
});
// The real logo needs the Next.js image build; this stand-in shows which look the footer asked for.
vi.mock("@/components/brand/wordmark", () => ({ Wordmark: ({ onDark }: { onDark?: boolean }) => createElement("span", { "data-logo": onDark ? "tile" : "plain" }) }));
vi.mock("@/lib/db/collections", () => ({ collections: vi.fn() }));

import { StorePage } from "@/components/store/store-page";
import { isDarkBackground } from "@/lib/contrast";
import { EMPTY_DESIGN } from "@/lib/store-design/rules";
import type { PublicStore } from "@/lib/stores/public";
import { THEME_PRESETS, THEME_PRESET_IDS, type ThemePresetId } from "@/lib/themes";

const store: PublicStore = { id: "s1", slug: "maya", name: "Maya", bio: null, avatarUrl: null, socialLinks: [], theme: { preset: "clean", accent: "#0056FF" }, currency: "usd", isOpen: true, pixels: null, pageBlocks: [] };
const logo = (preset: ThemePresetId, website: boolean) =>
  renderToStaticMarkup(createElement(StorePage, { store: { ...store, theme: { preset, accent: THEME_PRESETS[preset].accent, custom: website ? { ...EMPTY_DESIGN, layout: "website" } : null } }, products: [] })).match(/data-logo="(\w+)"/)?.[1];

describe("the footer logo", () => {
  it("tells dark backgrounds from light ones", () => {
    expect(["#FFFFFF", "#FFD84D", "#FFF1EA", "#F7F8FA"].map(isDarkBackground)).toEqual([false, false, false, false]);
    expect(["#0B0B12", "#0B0D2A", "#000000", "#1F2937"].map(isDarkBackground)).toEqual([true, true, true, true]);
  });

  it("sits on a white tile on dark themes and stays plain on light ones, in every layout", () => {
    for (const id of THEME_PRESET_IDS) {
      const preset = THEME_PRESETS[id];
      const pageDark = isDarkBackground(preset.pageGradient?.[0] ?? preset.background);
      expect([id, "page", logo(id, false)]).toEqual([id, "page", pageDark ? "tile" : "plain"]);
      expect([id, "website", logo(id, true)]).toEqual([id, "website", isDarkBackground(preset.card) ? "tile" : "plain"]);
    }
    expect(logo("neon", true)).toBe("tile");
    expect(logo("clean", true)).toBe("plain");
  });
});
