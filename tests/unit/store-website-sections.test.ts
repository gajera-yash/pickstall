import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// D-147, step 2: the Website sections, their band colors, and how every layout draws them.

vi.mock("server-only", () => ({}));
vi.mock("@/components/store/fonts", () => {
  const font = (name: string) => ({ className: `font-${name}-var`, cssVar: `var(--font-store-${name})` });
  return { storeSerif: { variable: "font-store-serif-var" }, STORE_FONTS: { sans: { className: "", cssVar: null }, serif: font("serif"), playfair: font("playfair"), grotesk: font("grotesk"), poppins: font("poppins"), mono: font("mono") } };
});
vi.mock("@/components/brand/wordmark", () => ({ Wordmark: () => null }));
vi.mock("@/lib/db/collections", () => ({ collections: vi.fn() }));

import { StorePage } from "@/components/store/store-page";
import { bandTheme, resolveTheme } from "@/components/store/store-theme";
import { AA_TEXT, contrastRatio } from "@/lib/contrast";
import { BLOCK_LIMITS, PAGE_BLOCKS_MAX, SECTION_BANDS, pageBlocksInput, type PageBlock } from "@/lib/page-blocks/rules";
import { EMPTY_DESIGN, type StoreDesign } from "@/lib/store-design/rules";
import type { PublicProduct, PublicStore } from "@/lib/stores/public";
import { STORE_LAYOUTS, THEME_PRESETS, THEME_PRESET_IDS } from "@/lib/themes";

const products = { id: "products1", type: "products" };
const none = { label: "", kind: "none", value: "" };
const store: PublicStore = { id: "s1", slug: "maya", name: "Maya", bio: "Design lessons", avatarUrl: null, socialLinks: [], theme: { preset: "clean", accent: "#0056FF" }, currency: "usd", isOpen: true, pixels: null, pageBlocks: [] };
const product: PublicProduct = { id: "p1", slug: "ui-course", title: "UI course", description: "Learn UI", descriptionDoc: null, coverUrl: null, priceCents: 4900, salePriceCents: null, buttonText: "Enroll", type: "course", course: { category: "design", accessDays: null, lessonCount: 12 } };
const review = { id: "r1", productId: "p1", buyerName: "Asha P.", rating: 5, text: "Loved every lesson", createdAt: new Date("2026-11-30T00:00:00Z") };

const sample = [
  { id: "feat0001", type: "featured", productSlug: "ui-course", title: "Start here" },
  { id: "bene0001", type: "features", title: "Why it works", items: [{ title: "Short lessons", text: "Ten minutes a day" }, { title: "Real projects", text: "" }] },
  { id: "step0001", type: "steps", title: "How it works", items: [{ title: "Pick a course", text: "" }, { title: "Learn", text: "At your pace" }] },
  { id: "abou0001", type: "about", heading: "About me", body: "I teach design.\nhttps://example.com", image: "" },
  products,
  { id: "revi0001", type: "reviews", title: "What buyers say" },
  { id: "faqs0001", type: "faq", title: "Questions", items: [{ question: "Do I get lifetime access?", answer: "Yes, forever." }] },
  { id: "ctas0001", type: "cta", heading: "Ready to start?", text: "Join today", button: { label: "Get the course", kind: "product", value: "ui-course" }, style: { box: "card", align: "center", spacing: "normal", band: "accent" } },
];
const blocks = () => pageBlocksInput.parse(sample);
const page = (pageBlocks: PageBlock[], layout: StoreDesign["layout"] = "website", extra: Partial<PublicStore> = {}) =>
  renderToStaticMarkup(createElement(StorePage, { store: { ...store, pageBlocks, reviews: [review], theme: { preset: "clean", accent: "#0056FF", custom: { ...EMPTY_DESIGN, layout } } , ...extra }, products: [product] }));

describe("Website section rules", () => {
  it("cleans and keeps every new section", () => {
    const parsed = pageBlocksInput.parse([...sample.slice(0, 4).map((block) => (block.type === "about" ? { ...block, heading: "<b>About</b> me" } : block)), ...sample.slice(4)]);
    expect(parsed).toEqual([
      { id: "feat0001", type: "featured", productSlug: "ui-course", title: "Start here" },
      { id: "bene0001", type: "features", title: "Why it works", items: [{ title: "Short lessons", text: "Ten minutes a day" }, { title: "Real projects", text: null }] },
      { id: "step0001", type: "steps", title: "How it works", items: [{ title: "Pick a course", text: null }, { title: "Learn", text: "At your pace" }] },
      { id: "abou0001", type: "about", heading: "About me", body: "I teach design.\nhttps://example.com", image: null },
      products,
      { id: "revi0001", type: "reviews", title: "What buyers say" },
      { id: "faqs0001", type: "faq", title: "Questions", items: [{ question: "Do I get lifetime access?", answer: "Yes, forever." }] },
      { id: "ctas0001", type: "cta", heading: "Ready to start?", text: "Join today", button: { label: "Get the course", target: { kind: "product", slug: "ui-course" } }, style: { box: "card", align: "center", spacing: "normal", band: "accent" } },
    ]);
  });

  it("refuses empty, unsafe and too long sections", () => {
    const bad = [
      { id: "feat0001", type: "featured", productSlug: "../x" },
      { id: "bene0001", type: "features", items: [] },
      { id: "bene0002", type: "features", items: Array.from({ length: BLOCK_LIMITS.itemsMax + 1 }, () => ({ title: "x", text: "" })) },
      { id: "step0001", type: "steps", items: [{ title: "  ", text: "x" }] },
      { id: "abou0001", type: "about", heading: "", body: "", image: "" },
      { id: "abou0002", type: "about", heading: "", body: "x", image: "javascript:alert(1)" },
      { id: "faqs0001", type: "faq", items: [{ question: "Why?", answer: "" }] },
      { id: "faqs0002", type: "faq", items: Array.from({ length: BLOCK_LIMITS.faqMax + 1 }, () => ({ question: "q", answer: "a" })) },
      { id: "ctas0001", type: "cta", heading: "", text: "", button: none },
      { id: "ctas0002", type: "cta", heading: "Go", text: "", button: { label: "Go", kind: "url", value: "javascript:alert(1)" } },
      { id: "ctas0003", type: "cta", heading: "Go", text: "", button: { label: "Go", kind: "url", value: "http://example.com" } },
      { id: "bene0003", type: "features", items: [{ title: "x".repeat(BLOCK_LIMITS.itemTitle + 1), text: "" }] },
      { id: "text0001", type: "text", heading: "", body: "x", style: { box: "card", align: "left", spacing: "normal", band: "neon" } },
    ];
    for (const block of bad) expect([block.id, pageBlocksInput.safeParse([products, block]).success]).toEqual([block.id, false]);
  });

  it("saves a band only when it is not the page color", () => {
    const [text] = pageBlocksInput.parse([{ id: "text0001", type: "text", heading: "", body: "x", style: { box: "card", align: "left", spacing: "normal", band: "plain" } }, products]);
    expect(text).not.toHaveProperty("style");
    const [soft] = pageBlocksInput.parse([{ id: "text0001", type: "text", heading: "", body: "x", style: { box: "card", align: "left", spacing: "normal", band: "soft" } }, products]);
    expect(soft).toMatchObject({ style: { band: "soft" } });
  });

  it("allows up to 20 sections besides the products", () => {
    expect(PAGE_BLOCKS_MAX).toBe(20);
    const many = Array.from({ length: PAGE_BLOCKS_MAX }, (_, i) => ({ id: `text${String(i).padStart(4, "0")}`, type: "text", heading: "", body: "x" }));
    expect(pageBlocksInput.safeParse([products, ...many]).success).toBe(true);
    expect(pageBlocksInput.safeParse([products, ...many, { id: "text9999", type: "text", heading: "", body: "x" }]).success).toBe(false);
  });
});

describe("band colors", () => {
  it("keep text readable in every theme and band", () => {
    for (const id of THEME_PRESET_IDS) {
      const theme = resolveTheme({ preset: id, accent: THEME_PRESETS[id].accent });
      for (const band of SECTION_BANDS) {
        const inner = bandTheme(theme, band).preset;
        const ratio = (color: string) => Math.round(contrastRatio(color, inner.background) * 100) / 100;
        expect([id, band, ratio(inner.text) >= AA_TEXT, ratio(inner.muted) >= AA_TEXT]).toEqual([id, band, true, true]);
      }
    }
  });

  it("keep buttons readable on the accent", () => {
    const theme = resolveTheme({ preset: "clean", accent: "#0056FF" });
    const accent = bandTheme(theme, "accent");
    expect(accent.preset.background).toBe("#0056FF");
    expect(contrastRatio(accent.onAccent, accent.accent)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(bandTheme(theme, "inverted").button.style).toBe("filled");
    expect(bandTheme(theme, "plain")).toBe(theme);
  });
});

describe("drawing the sections", () => {
  it("shows every section on the Website layout, each in its own band", () => {
    const html = page(blocks());
    for (const text of ["Start here", "Short lessons", "Ten minutes a day", "Pick a course", "About me", "Loved every lesson", "Asha P.", "Do I get lifetime access?", "Yes, forever.", "Ready to start?"]) expect([text, html.includes(text)]).toEqual([text, true]);
    for (const id of ["feat0001", "bene0001", "step0001", "abou0001", "revi0001", "faqs0001", "ctas0001"]) expect(html).toContain(`id="section-${id}"`);
    expect(html).toContain('href="/@maya/ui-course"');
    expect(html).toMatch(/id="section-ctas0001"[^>]*style="background:#0056FF;color:#FFFFFF"/);
    // One h1, item headings under their section heading, the FAQ without JavaScript.
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toMatch(/<h3[^>]*><span class="sr-only">Step 1: <\/span>Pick a course<\/h3>/);
    expect(html).toContain("<details");
    // The reviewer's short name and product, never an email.
    expect(html).toContain("Asha P.</span> · UI course");
    expect(html).not.toContain("@example");
  });

  it("puts named sections in the menu, but not the call to action", () => {
    const html = page(blocks());
    expect(html).toContain('href="#section-abou0001"');
    expect(html).toContain('href="#section-bene0001"');
    expect(html).not.toContain('href="#section-ctas0001"');
  });

  it("hides what has nothing to show", () => {
    const html = page(pageBlocksInput.parse([{ id: "feat0001", type: "featured", productSlug: "gone" }, products, { id: "revi0001", type: "reviews", title: "What buyers say" }]), "website", { reviews: [] });
    // No empty band, title or menu link for a product not on sale or a store without reviews.
    expect(html).not.toContain('id="section-feat0001"');
    expect(html).not.toContain('id="section-revi0001"');
    expect(html).not.toContain("What buyers say");
    const noButton = page(pageBlocksInput.parse([products, { id: "ctas0001", type: "cta", heading: "Soon", text: "", button: { label: "Old", kind: "product", value: "gone" } }]));
    expect(noButton).toContain("Soon");
    expect(noButton).not.toContain(">Old");
  });

  it("leaves out an empty section in the other layouts too", () => {
    const html = page(pageBlocksInput.parse([products, { id: "revi0001", type: "reviews", title: "What buyers say" }]), "stack", { reviews: [] });
    expect(html).not.toContain("What buyers say");
  });

  it("works in every layout", () => {
    for (const layout of STORE_LAYOUTS) {
      const html = page(blocks(), layout);
      expect([layout, html.includes("Short lessons"), html.includes("Ready to start?"), html.includes("Loved every lesson"), html.includes("Do I get lifetime access?")]).toEqual([layout, true, true, true, true]);
    }
  });
});
