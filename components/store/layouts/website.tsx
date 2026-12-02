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
import { AA_TEXT, contrastRatio } from "@/lib/contrast";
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
      {blocks.map((block) =>
        block.type === "products" ? (
          <Band key={block.id} id="products" theme={theme} band="soft">
            {(inner) => <ProductsSection store={store} products={products} theme={inner} />}
          </Band>
        ) : (
          <Band key={block.id} id={`section-${block.id}`} theme={theme} band={block.style?.band} spacing={block.style?.spacing}>
            {(inner) => <StoreBlock block={block} theme={inner} context={context} />}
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
    <div className={cn("@container flex flex-col", !preview && "min-h-dvh", frame.className)} style={frame.style}>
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
            <Wordmark className="h-5" href={preview ? "/" : badgeHref(store.slug)} />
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
        <h2 className="font-display text-h2 @3xl:text-h1" style={{ fontWeight: preset.displayWeight }}>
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

/**
 * The first screen: the creator's headline (or the store name), text (or the bio) and up to two
 * buttons, with an image beside it, centered, or behind it. Without an image of their own: the first
 * product's cover, then an accent panel with the store's initial.
 */
function Hero({ store, products, theme, href }: { store: PublicStore; products: PublicProduct[]; theme: StoreTheme; href: (button: SiteButton | null) => string | null }) {
  const { preset } = theme;
  const hero = (theme.site ?? EMPTY_SITE).hero;
  const image = safeImageSrc(hero.image ?? "") ?? safeImageSrc(products.find((product) => safeImageSrc(product.coverUrl))?.coverUrl ?? "");
  const cover = hero.look === "cover" && image !== null;
  const textColor = cover ? HERO_IMAGE_SHADE.text : preset.text;
  const mutedColor = cover ? HERO_IMAGE_SHADE.text : preset.muted;
  const center = hero.look === "center" || cover;
  // The creator's buttons, else one to the products when there are any.
  const buttons = [hero.primary, hero.secondary].flatMap((button, index) => {
    const link = href(button);
    return button && link ? [{ label: button.label, href: link, outline: index === 1 }] : [];
  });
  if (buttons.length === 0 && products.length > 0) buttons.push({ label: "See the products", href: "#products", outline: false });

  const words = (
    <div className={cn("flex max-w-2xl flex-col gap-5", center && "items-center text-center")}>
      <h1 className="font-display text-h1 break-words @3xl:text-display-l" style={{ fontWeight: preset.displayWeight, color: textColor }}>
        {hero.headline ?? store.name}
      </h1>
      {(hero.text ?? store.bio) && (
        <p className="text-body-l break-words whitespace-pre-line" style={{ color: mutedColor }}>
          {hero.text ?? store.bio}
        </p>
      )}
      {buttons.length > 0 && (
        <div className={cn("flex flex-wrap gap-3", center && "justify-center")}>
          {buttons.map((button) => (
            <ActionLink key={button.href + button.label} href={button.href} theme={theme} outline={button.outline} style={cover && button.outline ? { color: HERO_IMAGE_SHADE.text, borderColor: HERO_IMAGE_SHADE.text } : undefined}>
              {button.label}
              {!button.outline && <ArrowRight aria-hidden="true" className="size-4" />}
            </ActionLink>
          ))}
        </div>
      )}
    </div>
  );

  if (cover) {
    const shade = `color-mix(in srgb, ${HERO_IMAGE_SHADE.color} ${HERO_IMAGE_SHADE.opacity * 100}%, transparent)`;
    return (
      <section id="top" aria-label="Introduction" className="w-full scroll-mt-16" style={{ backgroundImage: `linear-gradient(${shade}, ${shade}), url("${image.replace(/["\\\n]/g, "")}")`, backgroundSize: "cover", backgroundPosition: "center" }}>
        <div className="mx-auto flex min-h-[28rem] w-full max-w-6xl items-center justify-center px-4 py-20 @3xl:min-h-[34rem] @3xl:px-8">{words}</div>
      </section>
    );
  }

  return (
    <section id="top" aria-label="Introduction" className="w-full scroll-mt-16">
      <div className={cn("mx-auto grid w-full max-w-6xl items-center gap-10 px-4 py-14 @3xl:px-8 @3xl:py-24", hero.look === "split" && "@3xl:grid-cols-2", center && "justify-items-center")}>
        {words}
        {hero.look === "split" &&
          (image ? (
            // An upload or the creator's https link on any host, so next/image (fixed hosts) cannot load it.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={image} alt="" referrerPolicy="no-referrer" fetchPriority="high" className="aspect-[4/3] w-full object-cover" style={{ borderRadius: preset.radiusPx, ...cardBorder(theme) }} />
          ) : (
            <span
              aria-hidden="true"
              className="relative isolate flex aspect-[4/3] w-full items-center justify-center overflow-hidden"
              style={{ borderRadius: preset.radiusPx, background: `linear-gradient(135deg, color-mix(in srgb, ${theme.accent} 28%, ${preset.card}) 0%, color-mix(in srgb, ${theme.accent} 8%, ${preset.card}) 100%)` }}
            >
              <span className="absolute -top-16 -right-12 -z-10 size-64 rounded-full" style={{ background: `color-mix(in srgb, ${theme.accent} 16%, transparent)` }} />
              <Avatar store={store} theme={theme} className="size-28 text-h1" />
            </span>
          ))}
      </div>
    </section>
  );
}

/** The theme's card border and shadow, for a picture that should match the cards. */
function cardBorder(theme: StoreTheme): CSSProperties {
  const { border, boxShadow } = cardStyle(theme);
  return { border, boxShadow };
}
