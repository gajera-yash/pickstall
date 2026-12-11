"use client";

import { ChevronDown, RotateCcw } from "lucide-react";
import { useState, type ReactNode } from "react";

import { useDesignDraft, useSaver } from "@/components/dashboard/design-draft";
import { Field } from "@/components/dashboard/editor-fields";
import { ImageUploader } from "@/components/dashboard/image-uploader";
import { WebsiteFields } from "@/components/dashboard/website-fields";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { WEBSITE_LAYOUT_OPEN } from "@/lib/config";
import { saveStoreDesignAction } from "@/lib/store-design/actions";
import {
  EMPTY_DESIGN,
  HEADING_FONTS,
  HEADING_FONT_LABELS,
  LAYOUT_CHOICES,
  LAYOUT_LABELS,
  RADIUS_MAX,
  designContrastProblem,
  designToForm,
  storeDesignInput,
  type StoreDesign,
  type StoreDesignForm,
} from "@/lib/store-design/rules";
import { THEME_PRESETS } from "@/lib/themes";

const HEX = /^#[0-9a-fA-F]{6}$/;
const opts = <T extends string>(entries: [T, string][]) => entries.map(([value, label]) => ({ value, label }));

/** A color with a picker and a hex box. Empty means "use the theme's color". */
function ColorInput({ id, label, hint, value, fallback, onChange }: { id: string; label: string; hint?: string; value: string; fallback: string; onChange: (value: string) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-2">
        <Input type="color" aria-label={`Pick ${label.toLowerCase()}`} value={(HEX.test(value) ? value : fallback).toLowerCase()} onChange={(event) => onChange(event.target.value.toUpperCase())} className="w-12 shrink-0 cursor-pointer p-1" />
        <Input id={id} aria-describedby={hint ? `${id}-hint` : undefined} value={value} placeholder={`Theme (${fallback})`} maxLength={7} spellCheck={false} autoCapitalize="none" onChange={(event) => onChange(event.target.value.trim())} />
        {value && (
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange("")} aria-label={`Use the theme's ${label.toLowerCase()}`}>
            Theme
          </Button>
        )}
      </div>
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-mute">
          {hint}
        </p>
      )}
    </div>
  );
}

/** One line under "Page layout" saying what the chosen layout looks like. */
const LAYOUT_HINTS: Record<StoreDesignForm["layout"], string> = {
  theme: "The layout that comes with your theme.",
  stack: "Everything in one column, like a link-in-bio page.",
  split: "Your photo and bio on the left, products on the right.",
  academy: "A course-school look with a big title at the top.",
  editorial: "A magazine look with large titles and lots of space.",
  bento: "Products in tiles of different sizes.",
  brutalist: "Bold poster look with heavy lines.",
  glass: "Soft see-through boxes over your background.",
  website: "A full website with a menu, a hero and a footer.",
};

function Group({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-4 border-t border-line pt-5 first:border-t-0 first:pt-0">
      <legend className="pb-1 font-display text-h4">{title}</legend>
      {description && <p className="text-sm text-mute">{description}</p>}
      {children}
    </fieldset>
  );
}

/** True when a choice outside "The basics" differs from the theme. */
function usesMoreOptions(form: StoreDesignForm): boolean {
  const blank = designToForm(null);
  const pick = (value: StoreDesignForm) => [value.colors.text, value.colors.muted, value.colors.card, value.background, value.headingWeight, value.button.style, value.radius, value.border, value.shadow, value.productView, value.header];
  return JSON.stringify(pick(form)) !== JSON.stringify(pick(blank));
}

/**
 * Customize (D-123): the creator's own design on top of the theme. Colors, background, headline
 * font, buttons, cards, layout and header. Every change shows in the Store preview at once; text
 * that would be hard to read is flagged here and refused on save.
 */
/** `saved` is what is saved now when it differs from `initial` (a template was applied, D-130). */
/** `products` are the store's products a Website button can go to (D-147). */
export function DesignCustomizer({ initial, saved: savedNow, products = [] }: { initial: StoreDesign | null; saved?: StoreDesign | null; products?: { slug: string; title: string }[] }) {
  const draft = useDesignDraft();
  const [form, setForm] = useState<StoreDesignForm>(() => designToForm(initial));
  const [saved, setSaved] = useState<StoreDesign | null>(savedNow === undefined ? initial : savedNow);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  // "More options" starts open only when one of them is already in use, so a saved choice is never hidden.
  const [moreOpen, setMoreOpen] = useState(() => usesMoreOptions(designToForm(initial)));

  const presetId = draft?.design.themePreset ?? "clean";
  const accent = draft?.design.accent ?? THEME_PRESETS[presetId].accent;
  const preset = THEME_PRESETS[presetId] ?? THEME_PRESETS.clean;
  const parsed = storeDesignInput.safeParse(form);
  const firstIssue = parsed.success ? null : parsed.error.issues[0];
  const problem = parsed.success ? designContrastProblem(preset, accent, parsed.data) : { field: firstIssue?.path.join(".") ?? "", message: firstIssue?.message ?? "Check your design." };
  // Website fields show their own problem under the field (D-147).
  const errorAt = (path: string) => (!parsed.success ? (parsed.error.issues.find((issue) => issue.path.join(".") === path)?.message ?? null) : null);
  const website = form.layout === "website";
  // Not open yet on the live site (D-147), unless this store already uses it.
  const layouts = LAYOUT_CHOICES.filter((value) => value !== "website" || WEBSITE_LAYOUT_OPEN || initial?.layout === "website");

  const update = (change: (current: StoreDesignForm) => StoreDesignForm) => {
    setMessage(null);
    const next = change(form);
    setForm(next);
    const result = storeDesignInput.safeParse(next);
    // The preview follows every valid step; a half-typed color keeps the last good one.
    if (result.success) draft?.patch({ custom: result.data });
  };

  // A design that changes nothing is saved as "follow the theme" (null).
  const current = parsed.success && JSON.stringify(parsed.data) !== JSON.stringify(EMPTY_DESIGN) ? parsed.data : null;
  const dirty = JSON.stringify(current) !== JSON.stringify(saved) || !parsed.success;

  // Saved with the Store design page's one Save button (D-125).
  useSaver("custom", dirty, async () => {
    if (!parsed.success || problem) {
      // A Website field shows its own problem under the field (D-147).
      setMessage(problem?.field.startsWith("site.") ? null : { kind: "error", text: problem?.message ?? "Check your design." });
      return false;
    }
    const result = await saveStoreDesignAction(current);
    if (!result.ok) {
      setMessage({ kind: "error", text: result.error });
      return false;
    }
    setSaved(current);
    draft?.markSaved({ custom: current });
    setMessage(null);
    return true;
  });

  // Back to the theme: clears every choice; saved with the page's Save button.
  const reset = () => {
    setMessage(null);
    setForm(designToForm(null));
    draft?.patch({ custom: null });
  };

  const colors = form.colors;
  const setColor = (key: keyof StoreDesignForm["colors"]) => (value: string) => update((current) => ({ ...current, colors: { ...current.colors, [key]: value } }));

  // A button-style problem shows under its field; when "More options" is closed it shows below instead.
  const fieldProblemShown = problem?.field === "button.style" && moreOpen;

  return (
    <div className="@container flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="font-display text-h3">Colors and style</h2>
          <p className="text-sm text-mute">Anything you leave on &quot;Theme&quot; keeps the look from step 1.</p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={reset}>
          <RotateCcw aria-hidden="true" className="size-4" />
          Undo all changes
        </Button>
      </div>

      <div className="flex flex-col gap-5">
        <Group title="The basics" description="The four things that change your store's look the most.">
          <div className="grid gap-4 @xl:grid-cols-2">
            <ColorInput id="design-background" label="Page color" hint="The color behind everything on your page." value={colors.background} fallback={preset.background} onChange={setColor("background")} />
            <Field id="design-font" label="Font for titles" hint="Used for your name and section titles.">
              <ChoiceSelect id="design-font" value={form.font} onValueChange={(font) => update((current) => ({ ...current, font: font as StoreDesignForm["font"] }))} options={HEADING_FONTS.map((value) => ({ value, label: HEADING_FONT_LABELS[value] }))} />
            </Field>
            <Field id="design-btn-shape" label="Button shape" hint="How the corners of your Buy buttons look. Their color is set in step 1.">
              <ChoiceSelect
                id="design-btn-shape"
                value={form.button.shape}
                onValueChange={(shape) => update((current) => ({ ...current, button: { ...current.button, shape: shape as StoreDesignForm["button"]["shape"] } }))}
                options={opts([["theme", "Theme corners"], ["square", "Square"], ["rounded", "Rounded"], ["pill", "Pill (fully round)"]])}
              />
            </Field>
            <Field id="design-layout" label="Page layout" hint={LAYOUT_HINTS[form.layout]}>
              <ChoiceSelect id="design-layout" value={form.layout} onValueChange={(layout) => update((current) => ({ ...current, layout: layout as StoreDesignForm["layout"] }))} options={layouts.map((value) => ({ value, label: LAYOUT_LABELS[value] }))} />
            </Field>
          </div>
        </Group>

        {website && (
          <Group title="Website" description="The menu, hero and footer of the Website layout.">
            <WebsiteFields value={form.site} products={products} onChange={(site) => update((current) => ({ ...current, site }))} errorAt={errorAt} />
          </Group>
        )}

        <Button type="button" variant="secondary" className="self-start" aria-expanded={moreOpen} aria-controls="design-more-options" onClick={() => setMoreOpen((open) => !open)}>
          <ChevronDown aria-hidden="true" className={`size-4 transition-transform motion-reduce:transition-none ${moreOpen ? "rotate-180" : ""}`} />
          {moreOpen ? "Fewer options" : "More options"}
        </Button>

        <div id="design-more-options" hidden={!moreOpen} className="flex flex-col gap-5">
          <Group title="More colors" description="The color of your text and of the boxes your products sit in.">
            <div className="grid gap-4 @xl:grid-cols-2">
              <ColorInput id="design-text" label="Main text" value={colors.text} fallback={preset.text} onChange={setColor("text")} />
              <ColorInput id="design-muted" label="Small text" hint="Descriptions, notes and dates." value={colors.muted} fallback={preset.muted} onChange={setColor("muted")} />
              <ColorInput id="design-card" label="Product boxes" value={colors.card} fallback={preset.card} onChange={setColor("card")} />
            </div>
          </Group>

          <Group title="Page background" description="Use one color, a gradient or a photo behind your page.">
            <Field id="design-bg-kind" label="Background type">
              <ChoiceSelect
                id="design-bg-kind"
                value={form.background.kind}
                onValueChange={(kind) => update((current) => ({ ...current, background: { ...current.background, kind: kind as StoreDesignForm["background"]["kind"] } }))}
                options={opts([["theme", "Theme background"], ["solid", "Page color only"], ["gradient", "Gradient (two colors)"], ["image", "Photo"]])}
              />
            </Field>
            {form.background.kind === "gradient" && (
              <div className="grid gap-4 @xl:grid-cols-2">
                <ColorInput id="design-grad-from" label="Top color" value={form.background.gradient[0]} fallback={preset.background} onChange={(value) => update((current) => ({ ...current, background: { ...current.background, gradient: [value, current.background.gradient[1]] } }))} />
                <ColorInput id="design-grad-to" label="Bottom color" value={form.background.gradient[1]} fallback={preset.card} onChange={(value) => update((current) => ({ ...current, background: { ...current.background, gradient: [current.background.gradient[0], value] } }))} />
              </div>
            )}
            {form.background.kind === "image" && (
              <ImageUploader
                id="design-bg-image"
                label="Background photo"
                kind="cover"
                shape="wide"
                value={form.background.image ?? ""}
                onChange={(image) => update((current) => ({ ...current, background: { ...current.background, image } }))}
                hint="It is softly covered with your page color, so text stays easy to read."
              />
            )}
          </Group>

          <Group title="Titles and buttons" description="Fine-tune how bold your titles are and how buttons are drawn.">
            <div className="grid gap-4 @xl:grid-cols-2">
              <Field id="design-weight" label="Title thickness">
                <ChoiceSelect
                  id="design-weight"
                  value={String(form.headingWeight)}
                  onValueChange={(value) => update((current) => ({ ...current, headingWeight: value === "theme" ? "theme" : (Number(value) as 600 | 800) }))}
                  options={opts([["theme", "Theme"], ["600", "Medium"], ["800", "Bold"]])}
                />
              </Field>
              <Field id="design-btn-style" label="Button fill" error={fieldProblemShown ? problem.message : null}>
                <ChoiceSelect
                  id="design-btn-style"
                  value={form.button.style}
                  onValueChange={(style) => update((current) => ({ ...current, button: { ...current.button, style: style as StoreDesignForm["button"]["style"] } }))}
                  options={opts([["filled", "Filled with color"], ["outline", "Outline only"]])}
                />
              </Field>
            </div>
          </Group>

          <Group title="Product boxes" description="The boxes that hold each product on your page.">
            <Field id="design-radius" label={`Corner roundness: ${form.radius === "theme" ? "theme" : `${form.radius}px`}`}>
              <div className="flex items-center gap-3">
                <input
                  id="design-radius"
                  type="range"
                  min={0}
                  max={RADIUS_MAX}
                  step={2}
                  value={form.radius === "theme" ? preset.radiusPx : form.radius}
                  onChange={(event) => update((current) => ({ ...current, radius: Number(event.target.value) }))}
                  className="w-full accent-[var(--blue)]"
                />
                {form.radius !== "theme" && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => update((current) => ({ ...current, radius: "theme" }))}>
                    Theme
                  </Button>
                )}
              </div>
            </Field>
            <div className="grid gap-4 @xl:grid-cols-2">
              <Field id="design-border" label="Outline">
                <ChoiceSelect id="design-border" value={form.border} onValueChange={(border) => update((current) => ({ ...current, border: border as StoreDesignForm["border"] }))} options={opts([["theme", "Theme"], ["none", "None"], ["thin", "Thin"], ["thick", "Thick"]])} />
              </Field>
              <Field id="design-shadow" label="Shadow">
                <ChoiceSelect id="design-shadow" value={form.shadow} onValueChange={(shadow) => update((current) => ({ ...current, shadow: shadow as StoreDesignForm["shadow"] }))} options={opts([["theme", "Theme"], ["none", "None"], ["soft", "Soft"], ["hard", "Hard"]])} />
              </Field>
              <Field id="design-products" label="Product arrangement" hint="Works on the Stack layout.">
                <ChoiceSelect id="design-products" value={form.productView} onValueChange={(view) => update((current) => ({ ...current, productView: view as StoreDesignForm["productView"] }))} options={opts([["grid", "Side by side (grid)"], ["list", "One below the other"]])} />
              </Field>
            </div>
          </Group>

          <Group title={website ? "Header and footer" : "Top of your page"} description={website ? "Social icons in your header and footer." : "Your photo, your name and an optional banner."}>
            {!website && (
              <Field id="design-header-align" label="Photo and name position">
                <ChoiceSelect id="design-header-align" value={form.header.align} onValueChange={(align) => update((current) => ({ ...current, header: { ...current.header, align: align as StoreDesignForm["header"]["align"] } }))} options={opts([["theme", "As the layout places them"], ["center", "Centered"], ["left", "On the left"]])} />
              </Field>
            )}
            {!website && (
              <ImageUploader id="design-cover" label="Banner image (optional)" kind="cover" shape="wide" value={form.header.cover ?? ""} onChange={(cover) => update((current) => ({ ...current, header: { ...current.header, cover } }))} hint="A wide picture at the very top of your store. 3:1 works best." />
            )}
            <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4">
              <span className="flex flex-col">
                <span className="text-sm font-semibold">Show social icons</span>
                <span className="text-sm text-mute">Links to the social accounts in your profile.</span>
              </span>
              <Switch checked={form.header.showSocial} onCheckedChange={(showSocial) => update((current) => ({ ...current, header: { ...current.header, showSocial } }))} aria-label="Show social icons" />
            </label>
          </Group>
        </div>

        {problem && !fieldProblemShown && !(website && problem.field.startsWith("site.")) && (
          <Alert variant="error" role="alert">
            <AlertDescription>{problem.message}</AlertDescription>
          </Alert>
        )}
        {message && (
          <Alert variant={message.kind === "success" ? "success" : "error"} role={message.kind === "error" ? "alert" : "status"}>
            <AlertDescription>{message.text}</AlertDescription>
          </Alert>
        )}
      </div>
    </div>
  );
}
