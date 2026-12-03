import { ArrowRight, Check, ChevronDown, ExternalLink, Quote } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";

import { PriceAndButton, ProductCover, ProductKind } from "@/components/store/layouts/parts";
import { Stars } from "@/components/store/stars";

import { borderColor, buttonStyle, cardStyle, type StoreTheme } from "@/components/store/store-theme";
import { embedUrlFor } from "@/lib/courses/video-links";
import { safeImageSrc } from "@/lib/media/media";
import { DEFAULT_IMAGE_GRID, DEFAULT_SECTION_STYLE, imagesOf, videosOf, type ImageGrid, type PageBlock, type SectionStyle } from "@/lib/page-blocks/rules";
import { siteButtonHref } from "@/lib/store-design/site";
import type { PublicProduct, PublicStore } from "@/lib/stores/public";
import { cn } from "@/lib/utils";

// Store page sections (D-101), drawn in the store's theme: its card style, colors, display font and
// corner radius. Creator text is plain text (React escapes it); links are https; the video player
// URL is rebuilt from the checked id; images are uploads or https.

const HTTPS_LINK = /(https:\/\/[^\s<]+)/g;

/** What sections that show store data need (D-147): the products on sale and the loaded reviews. */
export type BlockContext = { store: Pick<PublicStore, "slug" | "currency" | "reviews">; products: PublicProduct[] };

/** Plain text with its https links made clickable and line breaks kept. */
function Linked({ text, accent }: { text: string; accent: string }) {
  const parts = text.split(HTTPS_LINK);
  return (
    <>
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <a key={index} href={part} target="_blank" rel="noopener noreferrer nofollow ugc" className="break-all underline underline-offset-4" style={{ color: accent }}>
            {part}
          </a>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}

/** A section's box (D-123): the theme's card, just its outline, or nothing around the content. */
function boxStyle(theme: StoreTheme, box: SectionStyle["box"]): CSSProperties {
  if (box === "card") return cardStyle(theme);
  const radius = theme.preset.radiusPx;
  return box === "outline" ? { borderRadius: radius, border: `1px solid ${borderColor(theme.preset)}` } : { borderRadius: radius };
}

// Fixed class strings so Tailwind keeps them. Phones show at most two columns.
const IMAGE_COLUMN_CLASS: Record<ImageGrid["columns"], string> = { 1: "grid-cols-1", 2: "grid-cols-2", 3: "grid-cols-2 sm:grid-cols-3", 4: "grid-cols-2 sm:grid-cols-4" };
const IMAGE_GAP_CLASS: Record<ImageGrid["gap"], string> = { small: "gap-1", normal: "gap-3", large: "gap-5" };
const IMAGE_RATIO_CLASS: Record<ImageGrid["ratio"], string> = { original: "", square: "aspect-square", landscape: "aspect-video", portrait: "aspect-[4/5]" };

function Block({ block, theme, context }: { block: PageBlock; theme: StoreTheme; context?: BlockContext }) {
  const { preset } = theme;
  const look = ("style" in block && block.style) || DEFAULT_SECTION_STYLE;
  const surface = boxStyle(theme, look.box);
  const center = look.align === "center";
  // Without a box the text needs no inner padding on the sides.
  const pad = look.box === "none" ? "py-2" : "p-5";
  switch (block.type) {
    case "text":
      return (
        <section className={cn("flex flex-col gap-2", pad, center && "items-center text-center")} style={surface}>
          {block.heading && (
            <h2 className="font-display text-h3 break-words" style={{ fontWeight: preset.displayWeight }}>
              {block.heading}
            </h2>
          )}
          <p className="break-words whitespace-pre-line" style={{ color: preset.muted }}>
            <Linked text={block.body} accent={theme.accent} />
          </p>
        </section>
      );
    case "image": {
      const images = imagesOf(block).flatMap((image) => {
        const src = safeImageSrc(image.url);
        return src ? [{ src, alt: image.alt }] : [];
      });
      if (images.length === 0) return null;
      const grid = block.grid ?? DEFAULT_IMAGE_GRID;
      // One picture fills the section; several sit in the creator's grid, each rounded like the theme.
      const columns = images.length === 1 ? "grid-cols-1" : IMAGE_COLUMN_CLASS[grid.columns];
      const inner = look.box === "none" ? "" : images.length > 1 ? "p-3" : "";
      const itemRadius = images.length > 1 || look.box === "none" ? Math.max(0, preset.radiusPx - (inner ? 6 : 0)) : 0;
      return (
        <figure className={cn("grid overflow-hidden", columns, IMAGE_GAP_CLASS[grid.gap], inner)} style={surface}>
          {images.map((image, index) => (
            // An upload or the creator's https link on any host, so next/image (fixed hosts) cannot load it.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={index}
              src={image.src}
              alt={image.alt}
              referrerPolicy="no-referrer"
              loading="lazy"
              className={cn("w-full object-cover", IMAGE_RATIO_CLASS[grid.ratio], grid.ratio === "original" && images.length > 1 && "h-full")}
              style={{ borderRadius: itemRadius }}
            />
          ))}
        </figure>
      );
    }
    case "video": {
      const videos = videosOf(block);
      if (videos.length === 0) return null;
      const two = videos.length > 1 && block.columns === 2;
      const frame = (video: (typeof videos)[number], index: number) => (
        <iframe
          key={index}
          src={embedUrlFor(video)}
          title={videos.length > 1 ? `Video ${index + 1}` : "Video"}
          loading="lazy"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          referrerPolicy="strict-origin-when-cross-origin"
          className="aspect-video w-full border-0"
          style={videos.length > 1 ? { borderRadius: Math.max(0, preset.radiusPx - 6) } : undefined}
        />
      );
      if (videos.length === 1) {
        return (
          <div className="overflow-hidden" style={surface}>
            {frame(videos[0]!, 0)}
          </div>
        );
      }
      return (
        <div className={cn("grid gap-3 overflow-hidden", two && "sm:grid-cols-2", look.box !== "none" && "p-3")} style={surface}>
          {videos.map(frame)}
        </div>
      );
    }
    case "links":
      return (
        <nav aria-label="Links" className={cn("flex flex-col gap-3", center && "items-center")}>
          {block.links.map((link, index) => (
            <a
              key={index}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer nofollow ugc"
              className={cn("flex min-h-12 items-center justify-center gap-2 px-5 text-center text-button break-words", center && "w-full max-w-md")}
              style={buttonStyle(theme)}
            >
              {link.label}
              <ExternalLink aria-hidden="true" className="size-4 shrink-0" />
            </a>
          ))}
        </nav>
      );
    case "testimonial":
      return (
        <figure className={cn("flex flex-col gap-3", pad, center && "items-center text-center")} style={surface}>
          <Quote aria-hidden="true" className="size-6" style={{ color: theme.accent }} />
          <blockquote className="break-words whitespace-pre-line">{block.quote}</blockquote>
          {block.name && (
            <figcaption className="text-sm font-semibold" style={{ color: preset.muted }}>
              {block.name}
            </figcaption>
          )}
        </figure>
      );
    case "featured": {
      const product = context?.products.find((item) => item.slug === block.productSlug);
      if (!product || !context) return null;
      return (
        <Link href={`/@${context.store.slug}/${product.slug}`} className="grid overflow-hidden @3xl:grid-cols-2" style={cardStyle(theme)}>
          <ProductCover product={product} theme={theme} className="aspect-video h-full @3xl:aspect-auto @3xl:min-h-72" />
          <span className="flex flex-col justify-center gap-3 p-6 @3xl:p-10">
            <ProductKind product={product} theme={theme} />
            <span className="font-display text-h2 break-words @3xl:text-h1" style={{ fontWeight: preset.displayWeight }}>
              {product.title}
            </span>
            {product.description && (
              <span className="line-clamp-4 break-words" style={{ color: preset.muted }}>
                {product.description}
              </span>
            )}
            <span className="pt-2">
              <PriceAndButton product={product} theme={theme} currency={context.store.currency} />
            </span>
          </span>
        </Link>
      );
    }
    case "features":
    case "steps":
      return (
        <ol className={cn("grid gap-4", block.items.length > 1 && "@2xl:grid-cols-2", block.items.length > 2 && block.items.length !== 4 && "@5xl:grid-cols-3")}>
          {block.items.map((item, index) => (
            <li key={index} className={cn("flex flex-col gap-3", pad, center && "items-center text-center")} style={surface}>
              <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full font-display text-h4" style={{ background: theme.accent, color: theme.onAccent }}>
                {block.type === "steps" ? index + 1 : <Check className="size-5" />}
              </span>
              <h3 className="font-display text-h3 break-words" style={{ fontWeight: preset.displayWeight }}>
                {block.type === "steps" && <span className="sr-only">Step {index + 1}: </span>}
                {item.title}
              </h3>
              {item.text && (
                <p className="break-words whitespace-pre-line" style={{ color: preset.muted }}>
                  {item.text}
                </p>
              )}
            </li>
          ))}
        </ol>
      );
    case "about": {
      const photo = safeImageSrc(block.image ?? "");
      return (
        <section className={cn("grid items-center gap-6", photo && "@3xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] @3xl:gap-10", pad)} style={surface}>
          {photo && (
            // An upload or the creator's https link on any host, so next/image (fixed hosts) cannot load it.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt="" referrerPolicy="no-referrer" loading="lazy" className="aspect-[4/5] w-full object-cover @3xl:max-h-[28rem]" style={{ borderRadius: Math.max(0, preset.radiusPx - 4) }} />
          )}
          <div className={cn("flex flex-col gap-3", center && "items-center text-center")}>
            {block.heading && (
              <h2 className="font-display text-h2 break-words @3xl:text-h1" style={{ fontWeight: preset.displayWeight }}>
                {block.heading}
              </h2>
            )}
            <p className="text-body-l break-words whitespace-pre-line" style={{ color: preset.muted }}>
              <Linked text={block.body} accent={theme.accent} />
            </p>
          </div>
        </section>
      );
    }
    case "reviews": {
      const reviews = context?.store.reviews ?? [];
      if (reviews.length === 0) return null;
      const titles = new Map(context?.products.map((product) => [product.id, product.title]));
      return (
        <ul className="grid gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3">
          {reviews.map((review) => (
            <li key={review.id}>
              <figure className={cn("flex h-full flex-col gap-3", pad)} style={surface}>
                <Stars rating={review.rating} color={theme.accent} />
                <blockquote className="break-words whitespace-pre-line">{review.text}</blockquote>
                <figcaption className="mt-auto text-sm" style={{ color: preset.muted }}>
                  <span className="font-semibold" style={{ color: preset.text }}>
                    {review.buyerName}
                  </span>
                  {titles.get(review.productId) && <> · {titles.get(review.productId)}</>}
                </figcaption>
              </figure>
            </li>
          ))}
        </ul>
      );
    }
    case "faq":
      return (
        <div className="flex flex-col gap-3">
          {block.items.map((item, index) => (
            <details key={index} className="group" style={surface}>
              <summary className={cn("flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 font-semibold [&::-webkit-details-marker]:hidden", look.box === "none" ? "py-3" : "px-5 py-4")}>
                <span className="break-words">{item.question}</span>
                <ChevronDown aria-hidden="true" className="size-5 shrink-0 transition-transform duration-(--dur-fast) group-open:rotate-180 motion-reduce:transition-none" />
              </summary>
              <p className={cn("break-words whitespace-pre-line", look.box === "none" ? "pb-3" : "px-5 pb-5")} style={{ color: preset.muted }}>
                <Linked text={item.answer} accent={theme.accent} />
              </p>
            </details>
          ))}
        </div>
      );
    case "cta": {
      const link = block.button && context ? siteButtonHref(block.button.target, { slug: context.store.slug, productSlugs: context.products.map((product) => product.slug) }) : null;
      const external = link !== null && /^https:/i.test(link);
      return (
        <section className={cn("flex flex-col gap-4", look.box === "none" ? "py-4" : "p-8 @3xl:p-12", look.align === "left" ? "items-start" : "items-center text-center")} style={surface}>
          <h2 className="font-display text-h2 break-words @3xl:text-h1" style={{ fontWeight: preset.displayWeight }}>
            {block.heading}
          </h2>
          {block.text && (
            <p className="max-w-2xl text-body-l break-words whitespace-pre-line" style={{ color: preset.muted }}>
              {block.text}
            </p>
          )}
          {block.button && link && (
            <a href={link} {...(external ? { target: "_blank", rel: "noopener noreferrer nofollow ugc" } : {})} className="mt-2 inline-flex min-h-12 items-center justify-center gap-2 px-6 text-center text-button break-words" style={buttonStyle(theme)}>
              {block.button.label}
              <ArrowRight aria-hidden="true" className="size-4" />
            </a>
          )}
        </section>
      );
    }
    default:
      return null;
  }
}

/**
 * False for a section with nothing to show (D-147): a featured product that is not on sale, a Reviews
 * section without reviews, or images and videos that cannot be shown. It is then left out, title and
 * menu link included.
 */
export function blockShows(block: PageBlock, context?: BlockContext): boolean {
  switch (block.type) {
    case "featured":
      return Boolean(context?.products.some((product) => product.slug === block.productSlug));
    case "reviews":
      return (context?.store.reviews ?? []).length > 0;
    case "image":
      return imagesOf(block).some((image) => safeImageSrc(image.url));
    case "video":
      return videosOf(block).length > 0;
    default:
      return true;
  }
}

/** One section with its title (when it has one). */
/** `large`: the Website layout's bigger section titles (D-152). */
export function StoreBlock({ block, theme, context, large = false }: { block: PageBlock; theme: StoreTheme; context?: BlockContext; large?: boolean }) {
  return (
    <>
      {"title" in block && block.title && (
        <h2 className={cn("font-display break-words", large ? "text-h2 @3xl:text-display" : "text-h3 @3xl:text-h2", block.style?.align === "center" && "text-center")} style={{ fontWeight: theme.preset.displayWeight }}>
          {block.title}
        </h2>
      )}
      <Block block={block} theme={theme} context={context} />
    </>
  );
}

/** A run of sections (the ones above or below the products). Nothing when empty. */
export function StoreBlocks({ blocks, theme, context, className = "" }: { blocks: PageBlock[]; theme: StoreTheme; context?: BlockContext; className?: string }) {
  if (blocks.length === 0) return null;
  return (
    <div className={`flex w-full flex-col gap-4 ${className}`}>
      {blocks.filter((block) => blockShows(block, context)).map((block) => {
        const spacing = ("style" in block && block.style?.spacing) || "normal";
        return (
          // The id lets a Website menu link jump to the section (D-147).
          <div key={block.id} id={`section-${block.id}`} className={cn("flex scroll-mt-24 flex-col gap-4", spacing === "roomy" ? "py-6" : spacing === "compact" ? "-my-1" : undefined)}>
            <StoreBlock block={block} theme={theme} context={context} />
          </div>
        );
      })}
    </div>
  );
}
