import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Fixes from the QA sheet, #51 to #70. The database parts are in tests/integration/qa-customers-orders.test.ts.

const mocks = vi.hoisted(() => ({ create: vi.fn(), saveAddress: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/components/store/fonts", () => ({ storeSerif: { variable: "" }, STORE_FONTS: {} }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/marketing", useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/lib/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/auth/guards", () => ({ requireCreator: vi.fn(async () => ({ user: { id: "u1" }, store: { id: "s1", currency: "usd" } })) }));
vi.mock("@/lib/rate-limit", () => ({ rateLimitKey: (...parts: string[]) => parts.join(":"), takeRateLimit: vi.fn(async () => true) }));
vi.mock("@/lib/affiliates/queries", () => ({ createAffiliate: mocks.create, affiliateTotals: vi.fn(), recordAffiliatePayout: vi.fn(), setAffiliateActive: vi.fn() }));
vi.mock("@/lib/postal-address/queries", () => ({ savePostalAddress: mocks.saveAddress }));

import { fileNameFrom } from "@/components/dashboard/export-button";
import { MarketingNav } from "@/components/dashboard/marketing-nav";
import { ThemeFields } from "@/components/dashboard/theme-fields";
import { createAffiliateAction } from "@/lib/affiliates/actions";
import { coachingStepOfField } from "@/lib/coaching/editor-steps";
import { courseStepOfField } from "@/lib/courses/editor-steps";
import { csvResponseHeaders } from "@/lib/orders/export";
import { savePostalAddressAction } from "@/lib/postal-address/actions";
import { stepOfField, stepsDone } from "@/lib/products/editor-steps";
import { notDoneWithErrors, stepsWithErrors } from "@/lib/products/step-errors";
import { applyDesign, EMPTY_DESIGN } from "@/lib/store-design/rules";
import { STORE_TEMPLATES } from "@/lib/store-templates/catalog";
import { ACCENT_ON_PAGE_MIN, accentOnPage, THEME_PRESET_IDS, THEME_PRESETS } from "@/lib/themes";

beforeEach(() => vi.clearAllMocks());

describe("#52: a step with a problem is never done", () => {
  it("marks the product steps with problems, and only those", () => {
    const filled = stepsDone({ detailsOk: true, furthest: "publish", published: true });
    expect(filled).toEqual({ details: true, checkout: true, publish: true });
    const failed = { field: "salePrice", fields: { salePrice: "Too high", "question-0": "Write the question" } };
    expect(notDoneWithErrors(filled, stepsWithErrors(failed, stepOfField))).toEqual({ details: false, checkout: false, publish: true });
    expect(notDoneWithErrors(filled, stepsWithErrors({ field: "price" }, stepOfField))).toEqual({ details: false, checkout: true, publish: true });
    // Nothing failed, or a problem that belongs to no step (the connection, for example).
    for (const none of [null, {}, { field: "unknown" }]) expect(notDoneWithErrors(filled, stepsWithErrors(none, stepOfField))).toEqual(filled);
    expect(filled.details).toBe(true);
  });

  it("works for courses and coaching calls too", () => {
    expect(stepsWithErrors({ field: "title" }, courseStepOfField).size).toBe(1);
    expect(stepsWithErrors({ field: "title" }, coachingStepOfField)).toEqual(new Set(["details"]));
  });
});

describe("#54 and #55: every problem at once", () => {
  it("flags each required address field and the confirmation, and saves nothing", async () => {
    const result = await savePostalAddressAction({ line1: "", line2: "", city: " ", region: "", postalCode: "", country: "", confirmed: false });
    expect(result).toMatchObject({ ok: false, field: "line1" });
    expect(Object.keys((result as { fields: object }).fields).sort()).toEqual(["city", "confirmed", "country", "line1"]);
    expect(mocks.saveAddress).not.toHaveBeenCalled();
  });

  it("flags the affiliate's name, email, code and commission, and saves nothing", async () => {
    const result = await createAffiliateAction({ name: "", email: "nope", code: "bad code!", commissionPercent: 150 });
    expect(Object.keys((result as { fields: object }).fields).sort()).toEqual(["code", "commissionPercent", "email", "name"]);
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("still shows a code that is taken under its field", async () => {
    mocks.create.mockResolvedValue("taken");
    expect(await createAffiliateAction({ name: "Asha", email: "", code: "asha", commissionPercent: 20 })).toMatchObject({ ok: false, field: "code" });
  });
});

describe("#57: no up and down scrolling on the Marketing tabs", () => {
  it("has no tab reaching past the list that scrolls sideways", () => {
    const html = renderToStaticMarkup(createElement(MarketingNav));
    const list = html.match(/<ul class="([^"]*)"/)?.[1] ?? "";
    expect(list).toContain("overflow-x-auto");
    expect(list).not.toContain("border-b");
    for (const [, classes] of html.matchAll(/<a [^>]*class="([^"]*)"/g)) expect(classes).not.toContain("-mb-px");
  });
});

describe("#62: exports", () => {
  it("every export has a file name, so an error is never saved as a file", () => {
    const headers = new Headers(csvResponseHeaders("maya-orders.csv"));
    expect(fileNameFrom(headers.get("content-disposition"))).toBe("maya-orders.csv");
    expect(fileNameFrom(null)).toBeNull();
    expect(fileNameFrom("inline")).toBeNull();
  });
});

describe("#64 and #68: the accent color", () => {
  const render = (props: Partial<Parameters<typeof ThemeFields>[0]>) =>
    renderToStaticMarkup(createElement(ThemeFields, { themePreset: "bold", accent: "#FFFF00", onThemePreset: () => undefined, onAccent: () => undefined, fieldError: () => null, ...props }));

  it("warns about yellow on Bold without calling it good contrast, but not about a clear color", () => {
    const yellow = render({});
    expect(yellow).toContain("almost disappears on your page background");
    expect(yellow).not.toContain("Good contrast");
    const ink = render({ accent: "#0B0D2A" });
    expect(ink).toContain("Good contrast");
    expect(ink).not.toContain("almost disappears");
  });

  it("checks the creator's own background", () => {
    const dark = { ...EMPTY_DESIGN, colors: { ...EMPTY_DESIGN.colors, background: "#0B0D2A" }, background: { ...EMPTY_DESIGN.background, kind: "solid" as const } };
    expect(render({ custom: dark })).not.toContain("almost disappears");
    expect(render({ accent: "#0B0D2A", custom: dark })).toContain("almost disappears");
  });

  it("checks every color of a gradient", () => {
    expect(accentOnPage("#FFFFFF", { background: "#000000", pageGradient: ["#000000", "#FFFFFF"] })).toBe(1);
  });

  it("never warns about our own themes and templates", () => {
    for (const id of THEME_PRESET_IDS) expect([id, accentOnPage(THEME_PRESETS[id].accent, THEME_PRESETS[id]) >= ACCENT_ON_PAGE_MIN]).toEqual([id, true]);
    for (const template of STORE_TEMPLATES) {
      expect([template.id, accentOnPage(template.accent, applyDesign(THEME_PRESETS[template.preset], template.design)) >= ACCENT_ON_PAGE_MIN]).toEqual([template.id, true]);
    }
  });

  it("describes the accent color once", () => {
    expect(render({}).match(/stays? easy to read/g)).toHaveLength(1);
  });
});
