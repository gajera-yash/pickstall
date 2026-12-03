import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// D-147: the Website store layout, its hero, header button and footer, and who may pick it.

const mocks = vi.hoisted(() => ({ open: true, requireCreator: vi.fn(), updateStoreDesign: vi.fn(), takeRateLimit: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/components/store/fonts", () => {
  const font = (name: string) => ({ className: `font-${name}-var`, cssVar: `var(--font-store-${name})` });
  return { storeSerif: { variable: "font-store-serif-var" }, STORE_FONTS: { sans: { className: "", cssVar: null }, serif: font("serif"), playfair: font("playfair"), grotesk: font("grotesk"), poppins: font("poppins"), mono: font("mono") } };
});
vi.mock("@/components/brand/wordmark", () => ({ Wordmark: () => null }));
vi.mock("@/lib/db/collections", () => ({ collections: vi.fn() }));
vi.mock("@/lib/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/auth/guards", () => ({ requireCreator: mocks.requireCreator }));
vi.mock("@/lib/rate-limit", () => ({ rateLimitKey: (...parts: string[]) => parts.join(":"), takeRateLimit: mocks.takeRateLimit }));
vi.mock("@/lib/stores/queries", () => ({ updateStoreDesign: mocks.updateStoreDesign }));
vi.mock("@/lib/config", async (original) => ({
  ...(await original<typeof import("@/lib/config")>()),
  get WEBSITE_LAYOUT_OPEN() {
    return mocks.open;
  },
}));

import { StorePage } from "@/components/store/store-page";
import { saveStoreDesignAction } from "@/lib/store-design/actions";
import { EMPTY_DESIGN, designToForm, safeDesign, storeDesignInput, type StoreDesign } from "@/lib/store-design/rules";
import { EMPTY_SITE, siteButtonHref, siteToForm, type SiteDesignForm } from "@/lib/store-design/site";
import type { PublicProduct, PublicStore } from "@/lib/stores/public";
import { STORE_TEMPLATES } from "@/lib/store-templates/catalog";

const IMAGE = "/media/0b8f4b52-8d6c-4f6d-9d0e-3c3d6f1b2a10";
const form = (change: (value: ReturnType<typeof designToForm>) => void = () => {}) => {
  const value = designToForm(null);
  value.layout = "website";
  change(value);
  return value;
};
const website = (change?: (value: ReturnType<typeof designToForm>) => void): StoreDesign => storeDesignInput.parse(form(change));
const button = (label: string, kind: SiteDesignForm["cta"]["kind"], value = "") => ({ label, kind, value });

const store: PublicStore = { id: "s1", slug: "maya", name: "Maya Designs", bio: "Design lessons for busy people", avatarUrl: null, socialLinks: [{ kind: "instagram", url: "https://www.instagram.com/maya" }], theme: { preset: "clean", accent: "#0056FF" }, currency: "usd", isOpen: true, pixels: null, pageBlocks: [] };
const product: PublicProduct = { id: "p1", slug: "ui-course", title: "UI course", description: "Learn UI", descriptionDoc: null, coverUrl: IMAGE, priceCents: 4900, salePriceCents: null, buttonText: "Enroll", type: "course", course: { category: "design", accessDays: null, lessonCount: 12 } };
const render = (custom: StoreDesign, extra: Partial<PublicStore> = {}, products: PublicProduct[] = [product], preview = false) =>
  renderToStaticMarkup(createElement(StorePage, { store: { ...store, ...extra, theme: { preset: "clean", accent: "#0056FF", custom } }, products, preview }));

describe("website settings", () => {
  it("are empty by default and come back the same from the form", () => {
    expect(EMPTY_DESIGN.site).toEqual(EMPTY_SITE);
    expect(storeDesignInput.parse(designToForm(null))).toEqual(EMPTY_DESIGN);
    const saved = website((f) => {
      f.site.hero = { look: "cover", headline: "  Learn <b>UI</b>  ", text: "Line one\nLine two", image: IMAGE, primary: button("Start now", "product", "ui-course"), secondary: button("Read more", "url", "https://example.com/about"), chips: ["", "", "", ""] };
      f.site.cta = button("Shop", "products");
      f.site.footer = "Made with care";
    });
    expect(saved.site).toEqual({
      style: "classic",
      hero: { look: "cover", headline: "Learn UI", text: "Line one\nLine two", image: IMAGE, chips: [], primary: { label: "Start now", target: { kind: "product", slug: "ui-course" } }, secondary: { label: "Read more", target: { kind: "url", url: "https://example.com/about" } } },
      cta: { label: "Shop", target: { kind: "products" } },
      footer: "Made with care",
    });
    expect(storeDesignInput.parse(designToForm(saved))).toEqual(saved);
  });

  it("refuses unsafe links, images and missing button text, under the right field", () => {
    const issue = (change: (f: ReturnType<typeof form>) => void) => storeDesignInput.safeParse(form(change)).error?.issues[0]?.path.join(".");
    expect(issue((f) => (f.site.hero.primary = button("Go", "url", "javascript:alert(1)")))).toBe("site.hero.primary.value");
    expect(issue((f) => (f.site.hero.primary = button("Go", "url", "http://example.com")))).toBe("site.hero.primary.value");
    expect(issue((f) => (f.site.cta = button("Go", "product", "../admin")))).toBe("site.cta.value");
    expect(issue((f) => (f.site.cta = button("  ", "products")))).toBe("site.cta.label");
    expect(issue((f) => (f.site.cta = button("x".repeat(25), "products")))).toBe("site.cta.label");
    expect(issue((f) => (f.site.hero.headline = "x".repeat(81)))).toBe("site.hero.headline");
    expect(issue((f) => (f.site.hero.image = "javascript:alert(1)"))).toBe("site.hero.image");
    expect(issue((f) => (f.site.hero.look = "video" as never))).toBe("site.hero.look");
    // "No button" ignores whatever was typed.
    expect(website((f) => (f.site.cta = button("", "none", "javascript:x"))).site.cta).toBeNull();
  });

  it("reads designs saved before it, and keeps it when another layout is picked", () => {
    const old = { ...EMPTY_DESIGN, layout: "bento" } as Partial<StoreDesign>;
    delete old.site;
    expect(safeDesign(old)).toEqual({ ...EMPTY_DESIGN, layout: "bento" });
    expect(siteToForm(undefined)).toEqual(designToForm(null).site);
    const kept = website((f) => (f.site.footer = "Hello"));
    expect(safeDesign({ ...kept, layout: "stack" })?.site.footer).toBe("Hello");
    // A part it cannot read falls back to the default, and the rest of the design stays.
    expect(safeDesign({ ...kept, site: { hero: { look: "video" } } } as never)).toMatchObject({ layout: "website", site: { hero: { look: "split" }, footer: null } });
  });

  it("sends buttons only to the products, a product on sale or an https page", () => {
    const shop = { slug: "maya", productSlugs: ["ui-course"] };
    expect(siteButtonHref({ kind: "products" }, shop)).toBe("#products");
    expect(siteButtonHref({ kind: "product", slug: "ui-course" }, shop)).toBe("/@maya/ui-course");
    expect(siteButtonHref({ kind: "product", slug: "gone" }, shop)).toBeNull();
    expect(siteButtonHref({ kind: "url", url: "https://example.com" }, shop)).toBe("https://example.com");
  });

  it("works with every template", () => {
    for (const template of STORE_TEMPLATES) expect([template.id, storeDesignInput.safeParse(designToForm({ ...template.design, layout: "website" })).success]).toEqual([template.id, true]);
  });
});

describe("the Website layout", () => {
  it("has a header, a hero with one h1, the products and a footer", () => {
    const html = render(website());
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain('<main id="main"');
    expect(html).toMatch(/<header[^>]*sticky/);
    expect(html).toContain('id="products"');
    expect(html).toContain('href="/@maya/ui-course"');
    expect(html).toContain("<footer");
    expect(html).toContain("© Maya Designs");
    // Without their own texts: the store's name and bio, and a button to the products.
    expect(html).toMatch(/<h1[^>]*>Maya Designs<\/h1>/);
    expect(html).toContain("Design lessons for busy people");
    expect(html).toContain("See the products");
    expect(html).toContain("Shop now");
    expect(html).toContain('href="https://www.instagram.com/maya"');
  });

  it("uses the creator's hero, buttons and footer", () => {
    const html = render(
      website((f) => {
        f.site.hero = { ...f.site.hero, headline: "Design without stress", text: "Short lessons", primary: button("Get the course", "product", "ui-course"), secondary: button("About me", "url", "https://example.com/me") };
        f.site.cta = button("Book now", "products");
        f.site.footer = "Thanks for visiting";
      }),
    );
    expect(html).toMatch(/<h1[^>]*>Design without stress<\/h1>/);
    expect(html).toContain("Short lessons");
    expect(html).toMatch(/href="\/@maya\/ui-course"[^>]*>Get the course/);
    expect(html).toMatch(/href="https:\/\/example.com\/me" target="_blank" rel="noopener noreferrer nofollow ugc"/);
    expect(html).toContain("Book now");
    expect(html).toContain("Thanks for visiting");
    expect(html).not.toContain("See the products");
  });

  it("hides a button whose product is no longer on sale", () => {
    const html = render(website((f) => (f.site.hero.primary = button("Old offer", "product", "gone"))));
    expect(html).not.toContain("Old offer");
    expect(html).toContain("See the products");
  });

  it("darkens a background image and puts its text in white", () => {
    const html = render(website((f) => (f.site.hero = { ...f.site.hero, look: "cover", image: IMAGE })));
    expect(html).toContain(`url(&quot;${IMAGE}&quot;)`);
    expect(html).toMatch(/<h1[^>]*color:#FFFFFF/);
  });

  it("keeps an outline button readable with a pale accent", () => {
    const outlined = (accent: string) =>
      renderToStaticMarkup(createElement(StorePage, { store: { ...store, theme: { preset: "clean", accent, custom: website((f) => (f.site.hero.secondary = button("About", "products"))) } }, products: [product] })).match(/<a [^>]*style="([^"]*)"[^>]*>About/)?.[1] ?? "";
    expect(outlined("#0056FF")).toContain("color:#0056FF");
    // Yellow on white is far below 4.5:1, so the text uses the page's text color; the border keeps the accent.
    expect(outlined("#FFD60A")).toContain("color:#0B0D2A");
    expect(outlined("#FFD60A")).toContain("border:2px solid #FFD60A");
  });

  it("lists named sections in the menu, and every section has an anchor", () => {
    const pageBlocks = [
      { id: "about001", type: "text" as const, heading: "About me", body: "Hi" },
      { id: "products1", type: "products" as const },
      { id: "quote001", type: "testimonial" as const, quote: "Great", name: "Asha", title: "Kind words" },
    ];
    const html = render(website(), { pageBlocks });
    expect(html).toContain('href="#section-about001"');
    expect(html).toContain('id="section-about001"');
    expect(html).toContain('href="#section-quote001"');
    expect(html.indexOf("About me")).toBeLessThan(html.indexOf('id="products"'));
  });

  it("still looks finished with no products, photo or bio", () => {
    const html = render(website(), { bio: null, socialLinks: [] }, []);
    expect(html).toContain("Products are coming soon");
    expect(html).not.toContain("Shop now");
    expect(html).toMatch(/<h1[^>]*>Maya Designs<\/h1>/);
  });

  it("has no <main> of its own in the dashboard preview", () => {
    expect(render(website(), {}, [product], true)).not.toContain("<main");
  });
});

describe("saving the Website layout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.open = true;
    mocks.takeRateLimit.mockResolvedValue(true);
    mocks.updateStoreDesign.mockResolvedValue(true);
    mocks.requireCreator.mockResolvedValue({ user: { id: "u1" }, store: { id: "s1", theme: { preset: "clean", accent: "#0056FF", custom: null } } });
  });

  it("is allowed where it is open", async () => {
    // The editor sends the design as it is saved, with its buttons as {label, target}.
    const saved = website((f) => {
      f.site.hero.primary = button("Get it", "product", "ui-course");
      f.site.hero.secondary = button("About", "url", "https://example.com/about");
    });
    expect(await saveStoreDesignAction(saved)).toEqual({ ok: true, data: { saved: true } });
    expect(mocks.updateStoreDesign).toHaveBeenCalledWith("u1", saved);
  });

  it("is refused on the live site until it opens, except for a store that already uses it", async () => {
    mocks.open = false;
    expect(await saveStoreDesignAction(website())).toMatchObject({ ok: false, field: "layout" });
    expect(mocks.updateStoreDesign).not.toHaveBeenCalled();
    // Other layouts, with website settings kept, save as before.
    expect(await saveStoreDesignAction({ ...website((f) => (f.site.footer = "Kept")), layout: "stack" })).toMatchObject({ ok: true });
    mocks.requireCreator.mockResolvedValue({ user: { id: "u1" }, store: { id: "s1", theme: { preset: "clean", accent: "#0056FF", custom: { ...EMPTY_DESIGN, layout: "website" } } } });
    expect(await saveStoreDesignAction(website())).toMatchObject({ ok: true });
  });

  it("checks a saved-shape design again in full", async () => {
    const bad = website();
    expect(await saveStoreDesignAction({ ...bad, site: { ...bad.site, cta: { label: "Go", target: { kind: "url", url: "javascript:alert(1)" } } } })).toMatchObject({ ok: false, field: "site.cta.value" });
    expect(await saveStoreDesignAction({ ...bad, colors: { ...bad.colors, text: "red" } })).toMatchObject({ ok: false });
    expect(await saveStoreDesignAction("nonsense")).toMatchObject({ ok: false });
    expect(await saveStoreDesignAction({ colors: 5 })).toMatchObject({ ok: false });
    expect(mocks.updateStoreDesign).not.toHaveBeenCalled();
  });
});
