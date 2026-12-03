import type { SiteStyle } from "@/lib/store-design/site";
import type { ThemePreset } from "@/lib/themes";

// What each Website style (D-152) changes in the theme before the creator's own design applies, so a
// corner, border or shadow the creator chose in Customize still wins. Pure and client-safe.

export type StyleLook = {
  radiusPx: number;
  border: ThemePreset["border"];
  shadow: ThemePreset["shadow"];
  /** Used while the creator's button shape is "Theme corners". */
  buttonShape: "square" | "rounded" | "pill";
  /** A line in the accent color on top of every card. */
  cardEdge: boolean;
  /** Section and hero headings in capitals. */
  uppercase: boolean;
};

export const STYLE_LOOKS: Record<Exclude<SiteStyle, "classic">, StyleLook> = {
  pulse: { radiusPx: 4, border: { widthPx: 0, color: "none" }, shadow: "none", buttonShape: "square", cardEdge: true, uppercase: true },
  studio: { radiusPx: 24, border: { widthPx: 0, color: "none" }, shadow: "soft", buttonShape: "pill", cardEdge: false, uppercase: false },
  academy: { radiusPx: 18, border: { widthPx: 1, color: "soft" }, shadow: "none", buttonShape: "rounded", cardEdge: false, uppercase: false },
  pop: { radiusPx: 22, border: { widthPx: 2, color: "ink" }, shadow: "hard", buttonShape: "pill", cardEdge: false, uppercase: false },
};

/** The style's look, or null for the classic look and for other layouts. */
export function styleLook(layout: ThemePreset["layout"], style: SiteStyle | undefined): StyleLook | null {
  if (layout !== "website" || !style || style === "classic") return null;
  return STYLE_LOOKS[style] ?? null;
}

/** The theme with the style's corners, border and shadow, before the creator's design. */
export function withStyleLook(preset: ThemePreset, look: StyleLook | null): ThemePreset {
  return look ? { ...preset, radiusPx: look.radiusPx, border: look.border, shadow: look.shadow } : preset;
}
