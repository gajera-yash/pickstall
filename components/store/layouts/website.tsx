import { ArrowRight, Menu } from "lucide-react";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";

import { Wordmark } from "@/components/brand/wordmark";
import { PriceAndButton, ProductCover, ProductKind } from "@/components/store/layouts/parts";
import type { StoreLayoutProps } from "@/components/store/layouts/types";
import { WebsiteMenu } from "@/components/store/layouts/website-menu";
import { StoreBlock, blockShows } from "@/components/store/store-blocks";
import { SocialLinks } from "@/components/store/store-header";
import { bandTheme, buttonStyle, cardStyle, frameStyle, type StoreTheme } from "@/components/store/store-theme";
import { AA_TEXT, contrastRatio, isDarkBackground } from "@/lib/contrast";
import { badgeHref } from "@/lib/marketing/acquisition";
import { safeImageSrc } from "@/lib/media/media";
import type { PageBlock, SectionBand, SectionStyle } from "@/lib/page-blocks/rules";
import { EMPTY_SITE, siteButtonHref, type SiteButton } from "@/lib/store-design/site";
import type { PublicProduct, PublicStore } from "@/lib/stores/public";
import { HERO_IMAGE_SHADE } from "@/lib/themes";
import { cn } from "@/lib/utils";

/**
 * Website (D-147): the store as a landing page. A sticky header with a menu and a button, a hero,
 * the products and the creator's sections as full-width bands, and a footer. Everything is drawn in
 * the creator's theme. The menu on phones is a <details>, so it works without JavaScript.
 */
export function WebsiteLayout({ store, products, theme, preview }: StoreLayoutProps) {
  const blocks = shownBlocks(store, products);
  const productSlugs = products.map((product) => product.slug);
  const href = (button: SiteButton | null) => (button ? siteButtonHref(button.target, { slug: store.slug, productSlugs }) : null);
  const context = { store, products };
  return (
    <WebsiteShell store={store} products={products} theme={theme} preview={preview} onStorePage>
      <Hero store={store} products={products} theme={theme} href={href} />
      {theme.site.style === "pulse" && <HighlightStrip chips={theme.site.hero.chips} theme={theme} />}
      {blocks.map((block) =>
        block.type === "products" ? (
          <Band key={block.id} id="products" theme={theme} band="soft">
            {(inner) => <ProductsSection store={store} products={products} theme={inner} />}
          </Band>
        ) : (
          <Band key={block.id} id={`section-${block.id}`} theme={theme} band={block.style?.band} spacing={block.style?.spacing}>
            {(inner) => <StoreBlock block={block} theme={inner} context={context} large />}
          </Band>
        ),
      )}
    </WebsiteShell>
  );
}

/** The sections the page shows: a section with nothing to show is left out, with its menu link (D-147). */
function shownBlocks(store: PublicStore, products: PublicProduct[]): PageBlock[] {
  // No saved sections: just the products, like every other layout.
  const saved: PageBlock[] = store.pageBlocks.length > 0 ? store.pageBlocks : [{ id: "products", type: "products" }];
  return saved.filter((block) => block.type === "products" || blockShows(block, { store, products }));
}

/**
 * The Website header and footer around a page (D-147, D-149): the store page, or a product page with
 * `onStorePage` false, where the menu links go back to the store page's sections.
 */
export function WebsiteShell({ store, products, theme, preview = false, onStorePage, children }: { store: PublicStore; products: PublicProduct[]; theme: StoreTheme; preview?: boolean; onStorePage: boolean; children: ReactNode }) {
  const { preset } = theme;
  const site = theme.site ?? EMPTY_SITE;
  const frame = frameStyle(theme);
  const productSlugs = products.map((product) => product.slug);
  // "#products" on the store page, "/@maya#products" on a product page.
  const local = (href: string) => (href.startsWith("#") && !onStorePage ? `/@${store.slug}${href}` : href);
  const ctaHref = site.cta ? siteButtonHref(site.cta.target, { slug: store.slug, productSlugs }) : null;
  const menu = menuItems(shownBlocks(store, products), products.length > 0).map((item) => ({ ...item, href: local(item.href) }));
  const cta = site.cta ? (ctaHref ? { label: site.cta.label, href: local(ctaHref) } : null) : products.length > 0 ? { label: "Shop now", href: local("#products") } : null;
  const Body = preview ? "div" : "main";

  return (
    // Pulse (D-152) sets its page and section headings in capitals.
    <div className={cn("@container flex flex-col", !preview && "min-h-dvh", theme.uppercase && "[&_h1]:uppercase [&_h2]:uppercase", frame.className)} style={frame.style}>
      <header className="sticky top-0 z-20 border-b backdrop-blur" style={{ background: `color-mix(in srgb, ${preset.background} 88%, transparent)`, borderColor: line(theme) }}>
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 @3xl:px-8">
          <a href={onStorePage ? "#top" : `/@${store.slug}`} className="flex min-w-0 items-center gap-2.5 font-display text-h4" style={{ fontWeight: preset.displayWeight }}>
            <Avatar store={store} theme={theme} className="size-9 text-sm" />
            <span className="truncate">{store.name}</span>
          </a>
          <nav aria-label="Store" className="hidden items-center gap-6 @3xl:flex">
            {menu.map((item) => (
              <a key={item.href} href={item.href} className="text-sm font-semibold hover:underline hover:underline-offset-4" style={{ color: preset.muted }}>
                {item.label}
              </a>
            ))}
            {cta && <ActionLink href={cta.href} theme={theme} small>{cta.label}</ActionLink>}
          </nav>
          {(menu.length > 0 || cta) && (
            <WebsiteMenu className="group relative @3xl:hidden">
              <summary aria-label="Menu" className="flex size-11 cursor-pointer list-none items-center justify-center rounded-full border [&::-webkit-details-marker]:hidden" style={{ borderColor: line(theme) }}>
                <Menu aria-hidden="true" className="size-5" />
              </summary>
              <nav aria-label="Store" className="absolute right-0 mt-2 flex w-60 flex-col gap-1 p-2" style={cardStyle(theme)}>
                {menu.map((item) => (
                  <a key={item.href} href={item.href} className="flex min-h-11 items-center rounded-md px-3 text-sm font-semibold">
                    {item.label}
                  </a>
                ))}
                {cta && (
                  <ActionLink href={cta.href} theme={theme} small className="mt-1">
                    {cta.label}
                  </ActionLink>
                )}
              </nav>
            </WebsiteMenu>
          )}
        </div>
      </header>

      <Body {...(preview ? {} : { id: "main" })} className="flex flex-1 flex-col">
        {children}
      </Body>

      {/* The card color: text and secondary text are contrast-tested on it. */}
      <footer className="border-t" style={{ borderColor: line(theme), background: preset.card }}>
        <div className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-12 @3xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] @3xl:px-8">
          <div className="flex flex-col gap-3">
            <span className="flex items-center gap-2.5 font-display text-h4" style={{ fontWeight: preset.displayWeight }}>
              <Avatar store={store} theme={theme} className="size-9 text-sm" />
              <span className="min-w-0 break-words">{store.name}</span>
            </span>
            {(site.footer ?? store.bio) && (
              <p className="max-w-md text-sm break-words whitespace-pre-line" style={{ color: preset.muted }}>
                {site.footer ?? store.bio}
              </p>
            )}
            {theme.header.showSocial && <SocialLinks store={store} preset={preset} />}
          </div>
          {menu.length > 0 && (
            <nav aria-label="Footer" className="flex flex-col gap-2">
              {menu.map((item) => (
                <a key={item.href} href={item.href} className="flex min-h-11 items-center text-sm font-semibold hover:underline hover:underline-offset-4 @3xl:min-h-8">
                  {item.label}
                </a>
              ))}
            </nav>
          )}
        </div>
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 border-t px-4 py-5 text-xs @3xl:px-8" style={{ borderColor: line(theme), color: preset.muted }}>
          <span className="break-words">© {store.name}</span>
          <span className="flex items-center gap-2">
            Powered by
            {/* On live store pages the logo link is tagged with this store (D-119); the preview keeps plain "/". */}
            <Wordmark className="h-5" href={preview ? "/" : badgeHref(store.slug)} onDark={isDarkBackground(preset.card)} />
          </span>
        </div>
      </footer>
    </div>
  );
}

/** A faint line in the theme's text color. */
const line = ({ preset }: StoreTheme) => `color-mix(in srgb, ${preset.text} 12%, transparent)`;

/** Menu links: the products, then up to four sections the creator named (their title or heading). */
function menuItems(blocks: PageBlock[], hasProducts: boolean): { label: string; href: string }[] {
  const named = blocks.flatMap((block) => {
    // A call to action is not a place to go back to.
    const label = block.type === "text" || block.type === "about" ? block.heading : block.type !== "cta" && "title" in block ? block.title : null;
    return label ? [{ label: label.length > 24 ? `${label.slice(0, 23)}…` : label, href: `#section-${block.id}` }] : [];
  });
  return [...(hasProducts ? [{ label: "Products", href: "#products" }] : []), ...named.slice(0, 4)];
}

const BAND_PADDING: Record<SectionStyle["spacing"], string> = { compact: "py-8 @3xl:py-12", normal: "py-14 @3xl:py-20", roomy: "py-20 @3xl:py-28" };

/**
 * A full-width band of the page with its content in the site's column (D-147), in the section's band
 * color. `children` gets the theme to draw with inside it (see bandTheme).
 */
function Band({ id, theme, band, spacing = "normal", children }: { id?: string; theme: StoreTheme; band?: SectionBand; spacing?: SectionStyle["spacing"]; children: (inner: StoreTheme) => ReactNode }) {
  const inner = bandTheme(theme, band);
  const colored = band && band !== "plain";
  return (
    <section id={id} className="w-full scroll-mt-16" style={colored ? { background: inner.preset.background, color: inner.preset.text } : undefined}>
      <div className={cn("mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 @3xl:px-8", BAND_PADDING[spacing])}>{children(inner)}</div>
    </section>
  );
}

/** The product grid, in the band's theme. */
function ProductsSection({ store, products, theme }: { store: PublicStore; products: PublicProduct[]; theme: StoreTheme }) {
  const { preset } = theme;
  return (
    <>
      <div className="flex flex-col gap-2">
        <h2 className="font-display text-h2 @3xl:text-display" style={{ fontWeight: preset.displayWeight }}>
          {products.length === 1 ? "Featured" : "Shop"}
        </h2>
        <p style={{ color: preset.muted }}>{products.length === 0 ? "Products are coming soon. Check back later." : `${products.length} ${products.length === 1 ? "product" : "products"}`}</p>
      </div>
      {products.length > 0 && (
        <ul className="grid gap-5 @2xl:grid-cols-2 @5xl:grid-cols-3">
          {products.map((product) => (
            <li key={product.id}>
              <Link
                href={`/@${store.slug}/${product.slug}`}
                className="flex h-full flex-col overflow-hidden transition-transform duration-(--dur-fast) hover:-translate-y-0.5 motion-reduce:hover:translate-y-0"
                style={cardStyle(theme)}
              >
                <ProductCover product={product} theme={theme} className="aspect-video" />
                <span className="flex flex-1 flex-col gap-2 p-5">
                  <ProductKind product={product} theme={theme} />
                  <span className="font-display text-h3 break-words" style={{ fontWeight: preset.displayWeight }}>
                    {product.title}
                  </span>
                  {product.description && (
                    <span className="line-clamp-2 text-sm break-words" style={{ color: preset.muted }}>
                      {product.description}
                    </span>
                  )}
                  <span className="mt-auto pt-2">
                    <PriceAndButton product={product} theme={theme} currency={store.currency} />
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function ActionLink({ href, theme, small = false, outline = false, className, style, children }: { href: string; theme: StoreTheme; small?: boolean; outline?: boolean; className?: string; style?: CSSProperties; children: ReactNode }) {
  const outlined = buttonStyle({ ...theme, button: { ...theme.button, style: "outline" } });
  // An outline button's text is the accent on the page; a pale accent there uses the text color instead.
  const readable = contrastRatio(theme.accent, theme.preset.background) >= AA_TEXT ? outlined : { ...outlined, color: theme.preset.text };
  const look = outline ? { ...readable, ...style } : { ...buttonStyle(theme), ...style };
  const className_ = cn("inline-flex items-center justify-center gap-2 text-center text-button break-words", small ? "min-h-11 px-4" : "min-h-12 px-6", className);
  // A web page of the creator's opens in a new tab; links on this store stay here.
  if (/^https:/i.test(href)) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer nofollow ugc" className={className_} style={look}>
        {children}
      </a>
    );
  }
  return (
    <a href={href} className={className_} style={look}>
      {children}
    </a>
  );
}

function Avatar({ store, theme, className }: { store: PublicStore; theme: StoreTheme; className?: string }) {
  const src = safeImageSrc(store.avatarUrl);
  if (src) {
    // A creator's own https link on any host, so next/image (fixed remote hosts) cannot load it.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" referrerPolicy="no-referrer" className={cn("shrink-0 rounded-full object-cover", className)} />;
  }
  return (
    <span aria-hidden="true" className={cn("flex shrink-0 items-center justify-center rounded-full font-display", className)} style={{ background: theme.accent, color: theme.onAccent }}>
      {store.name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

/** The hero's buttons: the creator's, else one to the products when there are any. */
function heroButtons(products: PublicProduct[], theme: StoreTheme, href: (button: SiteButton | null) => string | null) {
  const hero = theme.site.hero;
  const buttons = [hero.primary, hero.secondary].flatMap((button, index) => {
    const link = href(button);
    return button && link ? [{ label: button.label, href: link, outline: index === 1 }] : [];
  });
  if (buttons.length === 0 && products.length > 0) buttons.push({ label: "See the products", href: "#products", outline: false });
  return buttons;
}

/** The hero's picture: the creator's image, else the first product cover. */
function heroImage(theme: StoreTheme, products: PublicProduct[]): string | null {
  return safeImageSrc(theme.site.hero.image ?? "") ?? safeImageSrc(products.find((product) => safeImageSrc(product.coverUrl))?.coverUrl ?? "");
}

/** The highlights as small tags, in the style's own shape. */
function Chips({ chips, theme, className }: { chips: string[]; theme: StoreTheme; className?: string }) {
  if (chips.length === 0) return null;
  const { preset } = theme;
  const style = theme.site.style;
  const look: CSSProperties =
    style === "pop"
      ? { background: preset.card, color: preset.text, border: `2px solid ${preset.text}`, borderRadius: 999 }
      : style === "studio"
        ? { background: preset.card, color: preset.text, borderRadius: 999 }
        : style === "academy"
          ? { background: preset.card, color: preset.text, border: `1px solid ${line(theme)}`, borderRadius: 10 }
          : { border: `1px solid ${line(theme)}`, borderRadius: Math.min(preset.radiusPx, 999), color: preset.text };
  return (
    <ul className={cn("flex flex-wrap gap-2", className)}>
      {chips.map((chip) => (
        <li key={chip} className="px-3 py-1.5 text-sm font-semibold break-words" style={look}>
          {chip}
        </li>
      ))}
    </ul>
  );
}

/** The headline, text and buttons every hero shares. */
function HeroWords({ store, products, theme, href, center = false, color, muted, chips = true }: { store: PublicStore; products: PublicProduct[]; theme: StoreTheme; href: (button: SiteButton | null) => string | null; center?: boolean; color?: string; muted?: string; chips?: boolean }) {
  const { preset } = theme;
  const hero = theme.site.hero;
  const style = theme.site.style;
  const buttons = heroButtons(products, theme, href);
  // Each style's headline: Pulse condensed and huge, Studio and Pop large, Academy tight.
  const size = style === "pulse" ? "text-[clamp(2.75rem,7cqw,5.5rem)] leading-[0.95]" : style === "classic" ? "text-h1 @3xl:text-display-l" : "text-[clamp(2.25rem,5.5cqw,4.25rem)] leading-[1.02]";
  return (
    <div className={cn("flex max-w-2xl flex-col gap-5", center && "items-center text-center")}>
      {chips && <Chips chips={hero.chips} theme={theme} className={cn(center && "justify-center")} />}
      <h1 className={cn("font-display break-words tracking-tight", size)} style={{ fontWeight: preset.displayWeight, color: color ?? preset.text }}>
        {hero.headline ?? store.name}
      </h1>
      {(hero.text ?? store.bio) && (
        <p className="max-w-xl text-body-l break-words whitespace-pre-line" style={{ color: muted ?? preset.muted }}>
          {hero.text ?? store.bio}
        </p>
      )}
      {buttons.length > 0 && (
        <div className={cn("flex flex-wrap gap-3", center && "justify-center")}>
          {buttons.map((button) => (
            <ActionLink key={button.href + button.label} href={button.href} theme={theme} outline={button.outline} style={color && button.outline ? { color, borderColor: color } : undefined}>
              {button.label}
              {!button.outline && <ArrowRight aria-hidden="true" className="size-4" />}
            </ActionLink>
          ))}
        </div>
      )}
    </div>
  );
}

/** A picture in the hero, or an accent panel with the store's initial when there is none. */
function HeroPicture({ store, theme, image, className, style }: { store: PublicStore; theme: StoreTheme; image: string | null; className?: string; style?: CSSProperties }) {
  const { preset } = theme;
  if (image) {
    // An upload or the creator's https link on any host, so next/image (fixed hosts) cannot load it.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={image} alt="" referrerPolicy="no-referrer" fetchPriority="high" className={cn("w-full object-cover", className)} style={style} />;
  }
  return (
    <span
      aria-hidden="true"
      className={cn("relative isolate flex w-full items-center justify-center overflow-hidden", className)}
      style={{ background: `linear-gradient(135deg, color-mix(in srgb, ${theme.accent} 30%, ${preset.card}) 0%, color-mix(in srgb, ${theme.accent} 8%, ${preset.card}) 100%)`, ...style }}
    >
      <span className="absolute -top-16 -right-12 -z-10 size-64 rounded-full" style={{ background: `color-mix(in srgb, ${theme.accent} 18%, transparent)` }} />
      <Avatar store={store} theme={theme} className="size-28 text-h1" />
    </span>
  );
}

/**
 * The first screen. Classic (D-147): image beside, centered, or behind the text. The Website styles
 * (D-152) each have their own composition: Pulse a full-width photo fading into the page, Studio an
 * arched frame, Academy a rounded frame with highlights on it, Pop a round sticker with a badge.
 */
function Hero({ store, products, theme, href }: { store: PublicStore; products: PublicProduct[]; theme: StoreTheme; href: (button: SiteButton | null) => string | null }) {
  const { preset } = theme;
  const hero = theme.site.hero;
  const style = theme.site.style;
  const image = heroImage(theme, products);
  const section = (children: ReactNode, sectionStyle?: CSSProperties) => (
    <section id="top" aria-label="Introduction" className="w-full scroll-mt-16" style={sectionStyle}>
      {children}
    </section>
  );
  const props = { store, products, theme, href };

  if (style === "pulse") {
    const bg = preset.background;
    // On wide pages the photo fills the right and fades into the page behind the text; on phones it
    // sits above the text, so the text is always on the plain page color.
    return section(
      <div className="relative isolate grid w-full @3xl:min-h-[36rem] @3xl:items-center">
        <div className="relative -z-10 h-64 @3xl:absolute @3xl:inset-0 @3xl:h-auto">
          <HeroPicture store={store} theme={theme} image={image} className="absolute inset-0 h-full" />
          <span aria-hidden="true" className="absolute inset-0 @3xl:hidden" style={{ background: `linear-gradient(180deg, transparent 40%, ${bg} 100%)` }} />
          <span aria-hidden="true" className="absolute inset-0 hidden @3xl:block" style={{ background: `linear-gradient(90deg, ${bg} 0%, ${bg} 42%, color-mix(in srgb, ${bg} 55%, transparent) 64%, color-mix(in srgb, ${bg} 10%, transparent) 100%)` }} />
        </div>
        <div className="mx-auto w-full max-w-6xl px-4 pt-2 pb-14 @3xl:px-8 @3xl:py-24">
          <HeroWords {...props} />
        </div>
      </div>,
    );
  }

  if (style === "studio") {
    return section(
      <div className="mx-auto grid w-full max-w-6xl items-center gap-10 px-4 py-14 @3xl:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] @3xl:px-8 @3xl:py-24">
        <HeroWords {...props} />
        <HeroPicture store={store} theme={theme} image={image} className="aspect-[4/5] max-h-[34rem] @3xl:max-h-none" style={{ borderRadius: "999px 999px 24px 24px" }} />
      </div>,
    );
  }

  if (style === "academy") {
    const [first, second] = hero.chips;
    const floating = (text: string, place: string) => (
      <span className={cn("absolute flex max-w-[70%] items-center gap-2 px-3 py-2 text-sm font-semibold break-words", place)} style={{ ...cardStyle(theme), borderRadius: 14 }}>
        <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ background: theme.accent }} />
        {text}
      </span>
    );
    return section(
      <div className="mx-auto grid w-full max-w-6xl items-center gap-10 px-4 py-14 @3xl:grid-cols-2 @3xl:px-8 @3xl:py-24">
        <HeroWords {...props} chips={hero.chips.length > 2} />
        <div className="relative px-3 py-5">
          <HeroPicture store={store} theme={theme} image={image} className="aspect-[4/3]" style={{ borderRadius: 28 }} />
          {first && floating(first, "top-0 left-0")}
          {second && floating(second, "right-0 bottom-0")}
        </div>
      </div>,
      { background: `linear-gradient(180deg, color-mix(in srgb, ${theme.accent} 8%, ${preset.background}) 0%, ${preset.background} 100%)` },
    );
  }

  if (style === "pop") {
    const [badge] = hero.chips;
    return section(
      <div className="mx-auto grid w-full max-w-6xl items-center gap-10 px-4 py-14 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)] @3xl:px-8 @3xl:py-24">
        <HeroWords {...props} />
        <div className="relative mx-auto w-full max-w-md p-4">
          <HeroPicture store={store} theme={theme} image={image} className="aspect-square" style={{ borderRadius: 999, border: `4px solid ${preset.text}`, boxShadow: `8px 8px 0 ${preset.text}` }} />
          {badge && (
            <span className="absolute top-2 right-0 max-w-[60%] -rotate-6 px-4 py-2 text-sm font-bold break-words" style={{ background: preset.text, color: preset.background, borderRadius: 999 }}>
              {badge}
            </span>
          )}
        </div>
      </div>,
    );
  }

  // Classic.
  const cover = hero.look === "cover" && image !== null;
  const center = hero.look === "center" || cover;
  if (cover) {
    const shade = `color-mix(in srgb, ${HERO_IMAGE_SHADE.color} ${HERO_IMAGE_SHADE.opacity * 100}%, transparent)`;
    return section(
      <div className="mx-auto flex min-h-[28rem] w-full max-w-6xl items-center justify-center px-4 py-20 @3xl:min-h-[34rem] @3xl:px-8">
        <HeroWords {...props} center color={HERO_IMAGE_SHADE.text} muted={HERO_IMAGE_SHADE.text} />
      </div>,
      { backgroundImage: `linear-gradient(${shade}, ${shade}), url("${image.replace(/["\\\n]/g, "")}")`, backgroundSize: "cover", backgroundPosition: "center" },
    );
  }
  return section(
    <div className={cn("mx-auto grid w-full max-w-6xl items-center gap-10 px-4 py-14 @3xl:px-8 @3xl:py-24", hero.look === "split" && "@3xl:grid-cols-2", center && "justify-items-center")}>
      <HeroWords {...props} center={center} />
      {hero.look === "split" && <HeroPicture store={store} theme={theme} image={image} className="aspect-[4/3]" style={{ borderRadius: preset.radiusPx, ...cardBorder(theme) }} />}
    </div>,
  );
}

/** Pulse's strip of highlights in the accent color, moving slowly (still for reduced motion). The same words are in the hero, so screen readers skip it. */
function HighlightStrip({ chips, theme }: { chips: string[]; theme: StoreTheme }) {
  if (chips.length === 0) return null;
  const words = [...chips, ...chips, ...chips];
  const row = () => (
    <span className="flex shrink-0 items-center gap-8 pr-8">
      {words.map((word, index) => (
        <span key={index} className="flex items-center gap-8 font-display text-h2 uppercase whitespace-nowrap">
          {word}
          <span aria-hidden="true">✦</span>
        </span>
      ))}
    </span>
  );
  return (
    <div aria-hidden="true" className="w-full overflow-hidden py-4" style={{ background: theme.accent, color: theme.onAccent }}>
      <div className="flex w-max animate-marquee motion-reduce:animate-none">
        {row()}
        {row()}
      </div>
    </div>
  );
}

/** The theme's card border and shadow, for a picture that should match the cards. */
function cardBorder(theme: StoreTheme): CSSProperties {
  const { border, boxShadow } = cardStyle(theme);
  return { border, boxShadow };
}
