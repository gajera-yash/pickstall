import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// D-152: the four Website styles, their highlights, and how they change the theme.

vi.mock("server-only", () => ({}));
vi.mock("@/components/store/fonts", () => {
  const font = (name: string) => ({ className: `font-${name}-var`, cssVar: `var(--font-store-${name})` });
  return {
    storeSerif: { variable: "font-store-serif-var" },
    STORE_FONTS: { sans: { className: "", cssVar: null }, serif: font("serif"), playfair: font("playfair"), grotesk: font("grotesk"), poppins: font("poppins"), mono: font("mono"), condensed: font("condensed"), jakarta: font("jakarta") },
  };
});
vi.mock("@/components/brand/wordmark", () => ({ Wordmark: () => null }));
vi.mock("@/lib/db/collections", () => ({ collections: vi.fn() }));

import { StorePage } from "@/components/store/store-page";
import { cardStyle, frameStyle, resolveTheme } from "@/components/store/store-theme";
import { designToForm, EMPTY_DESIGN, safeDesign, storeDesignInput, type StoreDesign } from "@/lib/store-design/rules";
import { SITE_STYLES, type SiteStyle } from "@/lib/store-design/site";
import { STYLE_LOOKS } from "@/lib/store-design/site-styles";
import { STORE_TEMPLATES } from "@/lib/store-templates/catalog";
import type { PublicProduct, PublicStore } from "@/lib/stores/public";

// What each style should do, written out so a change to a look is a visible test change.
const STORE_LOOKS_FOR_TEST = {
  pulse: { radiusPx: 4, shadow: "none", buttonShape: "square", cardEdge: true },
  studio: { radiusPx: 24, shadow: "soft", buttonShape: "pill", cardEdge: false },
  academy: { radiusPx: 18, shadow: "none", buttonShape: "rounded", cardEdge: false },
  pop: { radiusPx: 22, shadow: "hard", buttonShape: "pill", cardEdge: false },
} as const;

const IMAGE = "/media/0b8f4b52-8d6c-4f6d-9d0e-3c3d6f1b2a10";
const store: PublicStore = { id: "s1", slug: "maya", name: "Maya Fit", bio: "Strength for busy people", avatarUrl: null, socialLinks: [], theme: { preset: "clean", accent: "#0056FF" }, currency: "usd", isOpen: true, pixels: null, pageBlocks: [] };
const product: PublicProduct = { id: "p1", slug: "plan", title: "12-week plan", description: "A plan", descriptionDoc: null, coverUrl: IMAGE, priceCents: 4900, salePriceCents: null, buttonText: null, type: "digital", course: null };
const styled = (style: SiteStyle, change: (design: StoreDesign) => StoreDesign = (design) => design): StoreDesign =>
  change({ ...EMPTY_DESIGN, layout: "website", site: { ...EMPTY_DESIGN.site, style, hero: { ...EMPTY_DESIGN.site.hero, headline: "Train hard", chips: ["Home or gym", "Step-by-step"] } } });
const render = (custom: StoreDesign) => renderToStaticMarkup(createElement(StorePage, { store: { ...store, theme: { preset: "clean", accent: "#0056FF", custom } }, products: [product] }));

describe("the style setting", () => {
  it("keeps the style and up to four cleaned highlights", () => {
    const form = designToForm({ ...EMPTY_DESIGN, layout: "website" });
    form.site.style = "pulse";
    form.site.hero.chips = ["  Home <b>or</b> gym ", "", "Lifetime access", ""];
    expect(storeDesignInput.parse(form).site).toMatchObject({ style: "pulse", hero: { chips: ["Home or gym", "Lifetime access"] } });
    form.site.hero.chips = ["x".repeat(25), "", "", ""];
    expect(storeDesignInput.safeParse(form).error?.issues[0]?.path.join(".")).toBe("site.hero.chips.0");
    form.site.hero.chips = ["a", "b", "c", "d", "e"];
    expect(storeDesignInput.safeParse(form).success).toBe(false);
  });

  it("reads designs without a style as classic, and an unknown style too", () => {
    const old = { ...EMPTY_DESIGN, layout: "website" as const, site: { hero: { ...EMPTY_DESIGN.site.hero }, cta: null, footer: null } };
    expect(safeDesign(old)?.site).toMatchObject({ style: "classic", hero: { chips: [] } });
    expect(safeDesign({ ...EMPTY_DESIGN, site: { ...EMPTY_DESIGN.site, style: "neon" } } as never)?.site.style).toBe("classic");
  });
});

describe("how a style changes the theme", () => {
  it("sets corners, border, shadow and buttons while the creator left them on Theme", () => {
    expect(Object.keys(STORE_LOOKS_FOR_TEST)).toEqual(Object.keys(STYLE_LOOKS));
    for (const [style, look] of Object.entries(STORE_LOOKS_FOR_TEST)) {
      const theme = resolveTheme({ preset: "clean", accent: "#0056FF", custom: styled(style as SiteStyle) });
      expect([style, theme.preset.radiusPx, theme.preset.shadow, theme.button.shape, theme.cardEdge]).toEqual([style, look.radiusPx, look.shadow, look.buttonShape, look.cardEdge]);
    }
  });

  it("lets the creator's own choices win, and does nothing on other layouts or the classic look", () => {
    const own = resolveTheme({ preset: "clean", accent: "#0056FF", custom: styled("pop", (design) => ({ ...design, radius: 6, shadow: "none", button: { shape: "square", style: "filled" } })) });
    expect([own.preset.radiusPx, own.preset.shadow, own.button.shape]).toEqual([6, "none", "square"]);
    const classic = resolveTheme({ preset: "clean", accent: "#0056FF", custom: styled("classic") });
    expect([classic.preset.radiusPx, classic.button.shape, classic.cardEdge]).toEqual([12, "theme", false]);
    const otherLayout = resolveTheme({ preset: "clean", accent: "#0056FF", custom: { ...styled("pulse"), layout: "stack" } });
    expect([otherLayout.preset.radiusPx, otherLayout.cardEdge, otherLayout.uppercase]).toEqual([12, false, false]);
  });

  it("puts an accent edge on Pulse cards and turns off fake bold for the condensed font", () => {
    const pulse = resolveTheme({ preset: "clean", accent: "#0056FF", custom: { ...styled("pulse"), font: "condensed" } });
    expect(cardStyle(pulse)).toMatchObject({ borderTop: "3px solid #0056FF" });
    expect(frameStyle(pulse).style).toMatchObject({ fontSynthesisWeight: "none", "--font-bricolage": "var(--font-store-condensed)" });
  });
});

describe("drawing the styles", () => {
  it("gives each style its own first screen, with one h1 and the highlights", () => {
    const pulse = render(styled("pulse"));
    expect(pulse).toContain("[&amp;_h1]:uppercase");
    expect(pulse).toMatch(/<div aria-hidden="true" class="w-full overflow-hidden py-4"/);
    expect(pulse).toContain("animate-marquee motion-reduce:animate-none");
    expect(render(styled("studio"))).toContain("border-radius:999px 999px 24px 24px");
    expect(render(styled("pop"))).toMatch(/border-radius:999px;border:4px solid/);
    // Academy puts its first two highlights on the photo.
    const academy = render(styled("academy"));
    expect(academy).toMatch(/absolute flex max-w-\[70%\][^>]*>.*Home or gym/);
    for (const style of SITE_STYLES) {
      const html = render(styled(style));
      expect([style, (html.match(/<h1/g) ?? []).length, html.includes("Train hard"), html.includes("Home or gym")]).toEqual([style, 1, true, true]);
    }
  });

  it("works without highlights or a picture", () => {
    for (const style of SITE_STYLES) {
      const html = renderToStaticMarkup(createElement(StorePage, { store: { ...store, theme: { preset: "clean", accent: "#0056FF", custom: styled(style, (design) => ({ ...design, site: { ...design.site, hero: { ...design.site.hero, chips: [] } } })) } }, products: [{ ...product, coverUrl: null }] }));
      expect([style, html.includes("Train hard"), html.includes("animate-marquee")]).toEqual([style, true, false]);
    }
  });
});

describe("the Website templates", () => {
  it("cover the four styles, each with its own font", () => {
    const sites = STORE_TEMPLATES.filter((template) => template.design.layout === "website");
    expect(sites.map((template) => [template.design.site.style, template.design.font])).toEqual([
      ["pulse", "condensed"],
      ["studio", "serif"],
      ["academy", "jakarta"],
      ["pop", "grotesk"],
    ]);
  });
});
