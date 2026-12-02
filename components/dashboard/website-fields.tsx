"use client";

import { Field } from "@/components/dashboard/editor-fields";
import { ImageUploader } from "@/components/dashboard/image-uploader";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { HERO_LOOKS, HERO_LOOK_LABELS, SITE_LIMITS, SITE_TARGET_KINDS, SITE_TARGET_LABELS, type SiteButtonForm, type SiteDesignForm } from "@/lib/store-design/site";

type ProductChoice = { slug: string; title: string };

/** One website button: its text, where it goes, and the product or link. `fieldError` takes "label" or "value". */
export function ButtonFields({ id, label, value, products, onChange, fieldError }: { id: string; label: string; value: SiteButtonForm; products: ProductChoice[]; onChange: (next: SiteButtonForm) => void; fieldError: (part: "label" | "value") => string | null }) {
  // A product needs one to pick; the current choice stays visible even if it is no longer on sale.
  const kinds = SITE_TARGET_KINDS.filter((kind) => kind !== "product" || products.length > 0 || value.kind === "product");
  return (
    <fieldset className="flex flex-col gap-3 rounded-md border border-line p-4">
      <legend className="px-1 text-sm font-semibold">{label}</legend>
      <Field id={`${id}-kind`} label="Goes to">
        <ChoiceSelect id={`${id}-kind`} value={value.kind} onValueChange={(kind) => onChange({ ...value, kind: kind as SiteButtonForm["kind"], value: "" })} options={kinds.map((kind) => ({ value: kind, label: SITE_TARGET_LABELS[kind] }))} />
      </Field>
      {value.kind !== "none" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id={`${id}-label`} label="Button text" error={fieldError("label")} hint={`${value.label.length}/${SITE_LIMITS.buttonLabel}`}>
            <Input id={`${id}-label`} value={value.label} maxLength={SITE_LIMITS.buttonLabel} placeholder="Shop now" aria-invalid={fieldError("label") ? true : undefined} onChange={(event) => onChange({ ...value, label: event.target.value })} />
          </Field>
          {value.kind === "product" && (
            <Field id={`${id}-value`} label="Product" error={fieldError("value")}>
              <ChoiceSelect id={`${id}-value`} value={value.value} placeholder="Pick a product" invalid={!!fieldError("value")} onValueChange={(slug) => onChange({ ...value, value: slug })} options={products.map((product) => ({ value: product.slug, label: product.title }))} />
            </Field>
          )}
          {value.kind === "url" && (
            <Field id={`${id}-value`} label="Link" error={fieldError("value")}>
              <Input id={`${id}-value`} type="url" inputMode="url" value={value.value} maxLength={500} placeholder="https://" aria-invalid={fieldError("value") ? true : undefined} onChange={(event) => onChange({ ...value, value: event.target.value.trim() })} />
            </Field>
          )}
        </div>
      )}
    </fieldset>
  );
}

/**
 * The Website layout's own parts (D-147) in Customize: the first screen (hero), the header button and
 * the footer line. Empty fields fall back to the store's name, bio and products.
 */
export function WebsiteFields({ value, products, onChange, errorAt }: { value: SiteDesignForm; products: ProductChoice[]; onChange: (next: SiteDesignForm) => void; errorAt: (path: string) => string | null }) {
  const hero = value.hero;
  const setHero = (change: Partial<SiteDesignForm["hero"]>) => onChange({ ...value, hero: { ...hero, ...change } });
  return (
    <div className="flex flex-col gap-4">
      <Field id="site-hero-look" label="First screen" hint="What visitors see first, at the top of your store.">
        <ChoiceSelect id="site-hero-look" value={hero.look} onValueChange={(look) => setHero({ look: look as SiteDesignForm["hero"]["look"] })} options={HERO_LOOKS.map((look) => ({ value: look, label: HERO_LOOK_LABELS[look] }))} />
      </Field>
      <Field id="site-hero-headline" label="Headline (optional)" error={errorAt("site.hero.headline")} hint={`${hero.headline.length}/${SITE_LIMITS.headline}. Empty: your store name.`}>
        <Input id="site-hero-headline" value={hero.headline} maxLength={SITE_LIMITS.headline} placeholder="Learn the skills that change your work" onChange={(event) => setHero({ headline: event.target.value })} />
      </Field>
      <Field id="site-hero-text" label="Text under the headline (optional)" error={errorAt("site.hero.text")} hint={`${hero.text.length}/${SITE_LIMITS.text}. Empty: your bio.`}>
        <Textarea id="site-hero-text" value={hero.text} maxLength={SITE_LIMITS.text} rows={3} onChange={(event) => setHero({ text: event.target.value })} />
      </Field>
      {hero.look !== "center" && (
        <ImageUploader
          id="site-hero-image"
          label="Image (optional)"
          kind="cover"
          shape="wide"
          value={hero.image}
          onChange={(image) => setHero({ image })}
          hint={hero.look === "cover" ? "Shown behind the text and darkened, so the text stays easy to read." : "Empty: your first product's cover."}
        />
      )}
      <ButtonFields id="site-hero-primary" label="First button" value={hero.primary} products={products} onChange={(primary) => setHero({ primary })} fieldError={(part) => errorAt(`site.hero.primary.${part}`)} />
      <ButtonFields id="site-hero-secondary" label="Second button (outline)" value={hero.secondary} products={products} onChange={(secondary) => setHero({ secondary })} fieldError={(part) => errorAt(`site.hero.secondary.${part}`)} />
      <ButtonFields id="site-cta" label="Header button" value={value.cta} products={products} onChange={(cta) => onChange({ ...value, cta })} fieldError={(part) => errorAt(`site.cta.${part}`)} />
      <p className="-mt-2 text-sm text-mute">No header button: &quot;Shop now&quot; goes to your products.</p>
      <Field id="site-footer" label="Footer text (optional)" error={errorAt("site.footer")} hint={`${value.footer.length}/${SITE_LIMITS.footer}. Empty: your bio.`}>
        <Textarea id="site-footer" value={value.footer} maxLength={SITE_LIMITS.footer} rows={2} onChange={(event) => onChange({ ...value, footer: event.target.value })} />
      </Field>
    </div>
  );
}
