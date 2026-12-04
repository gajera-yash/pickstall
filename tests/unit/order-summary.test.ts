import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/store/fonts", () => {
  const font = (name: string) => ({ className: `font-${name}-var`, cssVar: `var(--font-store-${name})` });
  return {
    storeSerif: { variable: "font-store-serif-var" },
    STORE_FONTS: { sans: { className: "", cssVar: null }, serif: font("serif"), playfair: font("playfair"), grotesk: font("grotesk"), poppins: font("poppins"), mono: font("mono") },
  };
});
vi.mock("@/components/brand/wordmark", () => ({ Wordmark: () => null }));

import { OrderSummary } from "@/components/store/order-summary";
import { resolveTheme } from "@/components/store/store-theme";

// D-069: the checkout's order summary shows the regular price, discount, subtotal
// and the total the buyer pays (information only; the server recomputes it).
const theme = resolveTheme({ preset: "clean", accent: "#0056FF" });
const render = (priceCents: number, salePriceCents: number | null) =>
  renderToStaticMarkup(createElement(OrderSummary, { product: { title: "UI course", coverUrl: null, priceCents, salePriceCents }, storeName: "Maya", currency: "usd", theme }));

describe("order summary (D-069)", () => {
  it("shows subtotal, discount and total for a discounted product, with no zero fee or tax lines", () => {
    const html = render(4900, 2900);
    expect(html).toContain("Subtotal");
    expect(html).toContain("$49.00");
    expect(html).toContain("Discount");
    expect(html).toContain("−$20.00");
    expect(html).not.toContain("Platform fee");
    expect(html).not.toContain("Estimated tax");
    expect(html).toContain("$29.00");
    expect(html).toContain("by Maya");
  });

  it("shows subtotal and total without a discount, and Free for a free product", () => {
    const html = render(4900, null);
    expect(html).not.toContain("Discount");
    expect(html).toContain("Subtotal");
    expect(html).not.toContain("Platform fee");
    expect(html).not.toContain("Estimated tax");
    expect(html).toContain("$49.00");
    expect(render(0, null)).toContain("Free");
  });
});
