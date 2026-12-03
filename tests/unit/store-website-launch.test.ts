import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// D-149, step 3: Website templates, the Website header and footer on product pages, and the one
// switch that opens the layout and makes it the start of new stores.

const mocks = vi.hoisted(() => ({ open: true, insertOne: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/components/store/fonts", () => {
  const font = (name: string) => ({ className: `font-${name}-var`, cssVar: `var(--font-store-${name})` });
  return { storeSerif: { variable: "font-store-serif-var" }, STORE_FONTS: { sans: { className: "", cssVar: null }, serif: font("serif"), playfair: font("playfair"), grotesk: font("grotesk"), poppins: font("poppins"), mono: font("mono") } };
});
vi.mock("@/components/brand/wordmark", () => ({ Wordmark: () => null }));
vi.mock("@/lib/logger", () => ({ logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/db/collections", () => ({
  collections: vi.fn(async () => ({ stores: { insertOne: mocks.insertOne, find: () => ({ toArray: async () => Array.from({ length: 10 }, (_, i) => ({ foundingSpot: i + 1 })) }) }, deletedAccounts: { findOne: async () => null } })),
}));
vi.mock("@/lib/db/mongo", () => ({ isDuplicateKeyError: () => false }));
// The product page's client pieces are not what is tested here.
vi.mock("@/components/store/mobile-buy-bar", () => ({ MobileBuyBar: () => null }));
vi.mock("@/lib/config", async (original) => ({
  ...(await original<typeof import("@/lib/config")>()),
  get WEBSITE_LAYOUT_OPEN() {
    return mocks.open;
  },
}));

import { TemplatePicker } from "@/components/dashboard/template-picker";
import { ProductPage } from "@/components/store/product-page";
import { EMPTY_DESIGN, NEW_STORE_DESIGN } from "@/lib/store-design/rules";
import { STORE_TEMPLATES } from "@/lib/store-templates/catalog";
import { createDraftStore } from "@/lib/stores/create-draft-store";
import type { PublicProduct, PublicStore } from "@/lib/stores/public";

const store: PublicStore = {
  id: "s1",
  slug: "maya",
  name: "Maya Designs",
  bio: "Design lessons",
  avatarUrl: null,
  socialLinks: [],
  theme: { preset: "clean", accent: "#0056FF" },
  currency: "usd",
  isOpen: true,
  pixels: null,
  pageBlocks: [{ id: "about0001", type: "about", heading: "About me", body: "Hi", image: null }, { id: "products1", type: "products" }],
};
const product: PublicProduct = { id: "p1", slug: "ui-course", title: "UI course", description: "Learn UI", descriptionDoc: null, coverUrl: null, priceCents: 4900, salePriceCents: null, buttonText: "Enroll", type: "digital", course: null };
const productPage = (custom: typeof EMPTY_DESIGN | null) =>
  renderToStaticMarkup(createElement(ProductPage, { store: { ...store, theme: { ...store.theme, custom } }, product, buyable: true, storeProducts: [product] }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.open = true;
  mocks.insertOne.mockResolvedValue({ acknowledged: true });
});

describe("product pages on the Website layout", () => {
  it("keep the Website header and footer, with menu links back to the store page", () => {
    const html = productPage({ ...EMPTY_DESIGN, layout: "website" });
    expect(html).toMatch(/<header[^>]*sticky/);
    expect(html).toContain('href="/@maya#products"');
    expect(html).toContain('href="/@maya#section-about0001"');
    expect(html).toContain("© Maya Designs");
    // The product title stays the page's only h1; the store strip is replaced by the header.
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*>UI course<\/h1>/);
  });

  it("are unchanged on the other layouts", () => {
    const html = productPage(null);
    expect(html).not.toMatch(/<header[^>]*sticky/);
    expect(html).not.toContain("#section-about0001");
    expect(html).toContain('href="/@maya"');
  });
});

describe("the Website switch", () => {
  it("while open: new stores start as a website and the templates are offered", async () => {
    expect(await createDraftStore("11111111-1111-4111-8111-111111111111", "new-store", "new@example.com")).toBe("created");
    expect(mocks.insertOne.mock.calls[0]?.[0]).toMatchObject({ theme: { preset: "clean", accent: "#0056FF", custom: NEW_STORE_DESIGN } });
    expect(NEW_STORE_DESIGN).toEqual({ ...EMPTY_DESIGN, layout: "website" });
    const picker = renderToStaticMarkup(createElement(TemplatePicker, { hasSections: false, onApply: () => {}, onUndo: () => {}, canUndo: false }));
    expect(picker).toContain("Use the Pulse website template");
  });

  it("while closed: new stores keep the plain theme, and only the older templates show", async () => {
    mocks.open = false;
    expect(await createDraftStore("11111111-1111-4111-8111-111111111111", "new-store", "new@example.com")).toBe("created");
    expect(mocks.insertOne.mock.calls[0]?.[0]).toMatchObject({ theme: { preset: "clean", accent: "#0056FF" } });
    expect((mocks.insertOne.mock.calls[0]?.[0] as { theme: object }).theme).not.toHaveProperty("custom");
    const picker = renderToStaticMarkup(createElement(TemplatePicker, { hasSections: false, onApply: () => {}, onUndo: () => {}, canUndo: false }));
    for (const template of STORE_TEMPLATES) expect([template.id, picker.includes(`Use the ${template.name} template`)]).toEqual([template.id, template.design.layout !== "website"]);
  });
});
