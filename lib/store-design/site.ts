import { z } from "zod";

import { cleanText } from "@/lib/products/text";
import { httpsUrlSchema, imageField } from "@/lib/stores/schemas";

// The Website layout's own parts (D-147): the hero, the header button and the footer text. Pure and
// client-safe like the rest of the design rules. Only plain text, fixed options, an upload or https
// image, and buttons that go to the products, one of the store's products or an https page.

export const HERO_LOOKS = ["split", "center", "cover"] as const;
export type HeroLook = (typeof HERO_LOOKS)[number];
export const HERO_LOOK_LABELS: Record<HeroLook, string> = { split: "Image beside the text", center: "Centered", cover: "Full background image" };

export const SITE_LIMITS = { headline: 80, text: 240, buttonLabel: 24, footer: 160, chip: 24, chipsMax: 4 } as const;

/**
 * The Website style (D-152): how the hero, headings, cards and buttons look. "classic" is the look
 * from D-147. The others take their pattern from current landing page design, never one design.
 */
export const SITE_STYLES = ["classic", "pulse", "studio", "academy", "pop"] as const;
export type SiteStyle = (typeof SITE_STYLES)[number];
export const SITE_STYLE_LABELS: Record<SiteStyle, string> = { classic: "Classic", pulse: "Pulse: bold and athletic", studio: "Studio: calm and editorial", academy: "Academy: clean and structured", pop: "Pop: bright and playful" };

/** Where a website button goes. Section targets come with the new sections. */
export const SITE_TARGET_KINDS = ["none", "products", "product", "url"] as const;
export type SiteTargetKind = (typeof SITE_TARGET_KINDS)[number];
export const SITE_TARGET_LABELS: Record<SiteTargetKind, string> = { none: "No button", products: "Your products", product: "One product", url: "A web page (https)" };

export type SiteTarget = { kind: "products" } | { kind: "product"; slug: string } | { kind: "url"; url: string };
export type SiteButton = { label: string; target: SiteTarget };

export type SiteDesign = {
  style: SiteStyle;
  /** `chips`: up to 4 short highlights shown with the hero ("12-week plan"), D-152. */
  hero: { look: HeroLook; headline: string | null; text: string | null; image: string | null; primary: SiteButton | null; secondary: SiteButton | null; chips: string[] };
  /** The button at the right of the header. Null: "Shop now" to the products, when there are any. */
  cta: SiteButton | null;
  /** A line in the footer. Null: the store's bio. */
  footer: string | null;
};

export const EMPTY_SITE: SiteDesign = {
  style: "classic",
  hero: { look: "split", headline: null, text: null, image: null, primary: null, secondary: null, chips: [] },
  cta: null,
  footer: null,
};

/** A button as the form edits it: what it says, where it goes, and the product slug or link. */
export type SiteButtonForm = { label: string; kind: SiteTargetKind; value: string };
export type SiteDesignForm = {
  style: SiteStyle;
  /** Always 4 entries in the form; empty ones are not saved. */
  hero: { look: HeroLook; headline: string; text: string; image: string; primary: SiteButtonForm; secondary: SiteButtonForm; chips: string[] };
  cta: SiteButtonForm;
  footer: string;
};

const PRODUCT_SLUG = /^[a-z0-9-]{1,60}$/;

const text = (max: number, label: string, multiline = false) =>
  z
    .string()
    .max(max * 4)
    .transform((value) => cleanText(value, { multiline }))
    .pipe(z.string().max(max, { error: `${label}: use ${max} characters or fewer.` }))
    .transform((value) => (value === "" ? null : value));

/** A website button as the form edits it, saved as {label, target} or null for "No button". */
export const siteButtonInput = (label: string) =>
  z
    .object({ label: z.string().max(SITE_LIMITS.buttonLabel * 4), kind: z.enum(SITE_TARGET_KINDS), value: z.string().max(600) })
    .transform((input, ctx): SiteButton | null => {
      if (input.kind === "none") return null;
      const text = cleanText(input.label).replace(/\s+/g, " ");
      if (!text) {
        ctx.addIssue({ code: "custom", path: ["label"], message: `${label}: write the button text, or pick "No button".` });
        return z.NEVER;
      }
      if (text.length > SITE_LIMITS.buttonLabel) {
        ctx.addIssue({ code: "custom", path: ["label"], message: `${label}: use ${SITE_LIMITS.buttonLabel} characters or fewer.` });
        return z.NEVER;
      }
      if (input.kind === "products") return { label: text, target: { kind: "products" } };
      if (input.kind === "product") {
        if (!PRODUCT_SLUG.test(input.value)) {
          ctx.addIssue({ code: "custom", path: ["value"], message: `${label}: pick a product.` });
          return z.NEVER;
        }
        return { label: text, target: { kind: "product", slug: input.value } };
      }
      const url = httpsUrlSchema("link").safeParse(input.value);
      if (!url.success || !url.data) {
        ctx.addIssue({ code: "custom", path: ["value"], message: `${label}: enter a full link that starts with https://` });
        return z.NEVER;
      }
      return { label: text, target: { kind: "url", url: url.data } };
    });

const chips = z
  .array(z.string().max(SITE_LIMITS.chip * 4))
  .max(SITE_LIMITS.chipsMax, { error: `Use up to ${SITE_LIMITS.chipsMax} highlights.` })
  .transform((values, ctx) => {
    const out: string[] = [];
    values.forEach((value, index) => {
      const text = cleanText(value).replace(/\s+/g, " ");
      if (text.length > SITE_LIMITS.chip) ctx.addIssue({ code: "custom", path: [index], message: `Highlight ${index + 1}: use ${SITE_LIMITS.chip} characters or fewer.` });
      else if (text) out.push(text);
    });
    return out;
  });

export const siteInput = z
  .object({
    style: z.enum(SITE_STYLES),
    hero: z.object({
      look: z.enum(HERO_LOOKS),
      headline: text(SITE_LIMITS.headline, "Headline"),
      text: text(SITE_LIMITS.text, "Text under the headline", true),
      image: imageField("Hero image"),
      primary: siteButtonInput("First button"),
      secondary: siteButtonInput("Second button"),
      chips,
    }),
    cta: siteButtonInput("Header button"),
    footer: text(SITE_LIMITS.footer, "Footer text", true),
  })
  .transform(
    (input): SiteDesign => ({
      style: input.style,
      hero: { ...input.hero, image: input.hero.image ?? null },
      cta: input.cta,
      footer: input.footer,
    }),
  );

export const buttonToForm = (value: SiteButton | null | undefined): SiteButtonForm => {
  if (!value) return { label: "", kind: "none", value: "" };
  const { target } = value;
  return { label: value.label, kind: target.kind, value: target.kind === "product" ? target.slug : target.kind === "url" ? target.url : "" };
};

/** The saved website parts as the form shows them (missing parts: the defaults). */
export function siteToForm(site: SiteDesign | null | undefined): SiteDesignForm {
  const s = site ?? EMPTY_SITE;
  const hero = s.hero ?? EMPTY_SITE.hero;
  const savedChips = Array.isArray(hero.chips) ? hero.chips.filter((chip) => typeof chip === "string").slice(0, SITE_LIMITS.chipsMax) : [];
  return {
    // A style this version does not know falls back to the classic look.
    style: SITE_STYLES.includes(s.style) ? s.style : "classic",
    hero: {
      chips: [...savedChips, "", "", "", ""].slice(0, SITE_LIMITS.chipsMax),
      look: HERO_LOOKS.includes(hero.look) ? hero.look : "split",
      headline: hero.headline ?? "",
      text: hero.text ?? "",
      image: hero.image ?? "",
      primary: buttonToForm(hero.primary),
      secondary: buttonToForm(hero.secondary),
    },
    cta: buttonToForm(s.cta),
    footer: s.footer ?? "",
  };
}

/** Where a button's link goes on the store page, or null when its product is no longer on sale. */
export function siteButtonHref(target: SiteTarget, store: { slug: string; productSlugs: readonly string[] }): string | null {
  if (target.kind === "products") return "#products";
  if (target.kind === "product") return store.productSlugs.includes(target.slug) ? `/@${store.slug}/${target.slug}` : null;
  return target.url;
}
