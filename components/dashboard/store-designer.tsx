"use client";

import { Eye, Info, LayoutList, Shapes, SlidersHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";

import { UnsavedChangesGuard } from "@/components/dashboard/unsaved-changes";
import { DesignCustomizer } from "@/components/dashboard/design-customizer";
import { DesignDraftProvider, useDesignDraft } from "@/components/dashboard/design-draft";
import { PageTour } from "@/components/tours/tour-provider";
import { LiveStorePreview } from "@/components/dashboard/live-store-preview";
import { PageDesignForm } from "@/components/dashboard/page-design-form";
import { PageSectionsEditor } from "@/components/dashboard/page-sections-editor";
import { TemplatePicker } from "@/components/dashboard/template-picker";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { PageBlock } from "@/lib/page-blocks/rules";
import type { StoreDesign } from "@/lib/store-design/rules";
import type { StoreTemplate } from "@/lib/store-templates/catalog";
import type { ThemePresetId } from "@/lib/themes";
import type { PublicProduct, PublicStore } from "@/lib/stores/public";

type Props = {
  store: PublicStore;
  products: PublicProduct[];
  isPublished: boolean;
  custom: StoreDesign | null;
  blocks: PageBlock[];
};

/**
 * Store design (D-125): its own page so designing is calm. The editor on the left in three numbered
 * steps (D-161): 1. Pick a look (templates (D-130), then theme and button color), 2. Colors and style
 * (optional), 3. Page content (sections). A large live preview on the right (a full-screen preview on
 * phones), and one Save button for everything that changed.
 */
export function StoreDesigner(props: Props) {
  const { store, custom, blocks } = props;
  return (
    <DesignDraftProvider saved={{ themePreset: store.theme.preset, accent: store.theme.accent, custom, blocks }}>
      <Designer {...props} />
    </DesignDraftProvider>
  );
}

/** What the editors start from: the saved design, or a template (D-130). `version` remounts them. */
type Seed = { themePreset: ThemePresetId; accent: string; custom: StoreDesign | null; blocks: PageBlock[] };

function Designer({ store, products, isPublished, custom, blocks }: Props) {
  const router = useRouter();
  const draft = useDesignDraft();
  // Every store starts on step 1, where the look is picked.
  const [tab, setTab] = useState("look");
  const [seed, setSeed] = useState<Seed & { version: number }>({ themePreset: store.theme.preset, accent: store.theme.accent, custom, blocks, version: 0 });
  const [undo, setUndo] = useState<Seed | null>(null);

  // Restarts the three editors from `next` and shows it in the preview; nothing is saved yet.
  const restart = (next: Seed) => {
    setSeed((current) => ({ ...next, version: current.version + 1 }));
    draft?.patch(next);
  };
  const applyTemplate = (template: StoreTemplate, withSections: boolean) => {
    if (!draft) return;
    setUndo({ themePreset: draft.design.themePreset, accent: draft.design.accent, custom: draft.design.custom, blocks: draft.design.blocks });
    restart({ themePreset: template.preset, accent: template.accent, custom: template.design, blocks: withSections ? template.blocks : draft.design.blocks });
  };
  const undoTemplate = () => {
    if (undo) restart(undo);
    setUndo(null);
  };
  // After a restart the editors compare against what is really saved, so Save lights up.
  const saved = seed.version > 0 ? draft?.saved : undefined;
  const [previewOpen, setPreviewOpen] = useState(false);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [saving, startSave] = useTransition();
  const unsaved = draft?.unsaved ?? false;

  const shown: PublicStore = draft
    ? { ...store, theme: { preset: draft.design.themePreset, accent: draft.design.accent, custom: draft.design.custom }, pageBlocks: draft.design.blocks }
    : store;

  const save = () =>
    startSave(async () => {
      setMessage(null);
      const ok = (await draft?.saveAll()) ?? true;
      if (ok) {
        setMessage({ kind: "success", text: "Saved. Your store page shows the new design." });
        router.refresh();
      } else {
        setMessage({ kind: "error", text: "Some changes couldn't be saved. Check the message in the open step, or the other steps." });
      }
    });

  return (
    <div className="flex flex-col gap-5">
      <UnsavedChangesGuard when={unsaved} />
      <PageTour id="store-design" />
      <div className="sticky top-16 z-10 -mx-4 -mt-6 flex flex-wrap items-center justify-between gap-3 border-b border-line bg-bg/95 px-4 py-3 backdrop-blur md:-mx-6 md:px-6 lg:-mx-8 lg:px-8">
        <div className="flex min-w-0 flex-col">
          <h1 className="font-display text-h2">Store design</h1>
          <p className="text-sm text-mute">Changes show in the preview right away. Save to publish them.</p>
        </div>
        <div className="flex items-center gap-2">
          {unsaved ? <Badge variant="testMode">Unsaved changes</Badge> : isPublished ? <Badge variant="live">Live</Badge> : <Badge variant="draft">Draft</Badge>}
          <Button type="button" variant="secondary" className="lg:hidden" onClick={() => setPreviewOpen(true)}>
            <Eye aria-hidden="true" className="size-4" />
            Preview
          </Button>
          <Button type="button" onClick={save} loading={saving} disabled={!unsaved} data-tour="design-save">
            Save
          </Button>
        </div>
      </div>

      {message && (
        <Alert variant={message.kind === "success" ? "success" : "error"} role={message.kind === "error" ? "alert" : "status"}>
          <AlertDescription>{message.text}</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-start">
        <Tabs value={tab} onValueChange={setTab} className="min-w-0 gap-0 overflow-hidden rounded-xl border border-line bg-surface">
          <TabsList aria-label="Store design" className="overflow-x-auto px-4 sm:px-6" data-tour="design-tabs">
            <TabsTrigger value="look">
              <Shapes aria-hidden="true" className="max-sm:hidden" />
              1. Pick a look
            </TabsTrigger>
            <TabsTrigger value="style">
              <SlidersHorizontal aria-hidden="true" className="max-sm:hidden" />
              2. Style
            </TabsTrigger>
            <TabsTrigger value="sections">
              <LayoutList aria-hidden="true" className="max-sm:hidden" />
              3. Content
            </TabsTrigger>
          </TabsList>
          {/* forceMount keeps each editor's unsaved work while another tab is open. */}
          <div className="p-5 sm:p-6">
            <TabsContent value="look" forceMount className="flex flex-col gap-8 data-[state=inactive]:hidden">
              <StepIntro>Choose how your store looks. A ready-made look sets everything at once; you can still change any part in steps 2 and 3.</StepIntro>
              <TemplatePicker hasSections={blocks.some((block) => block.type !== "products")} onApply={applyTemplate} onUndo={undoTemplate} canUndo={undo !== null} />
              <div className="border-t border-line pt-6">
                <PageDesignForm key={`theme-${seed.version}`} initial={{ themePreset: seed.themePreset, accent: seed.accent }} saved={saved ? { themePreset: saved.themePreset, accent: saved.accent } : undefined} />
              </div>
            </TabsContent>
            <TabsContent value="style" forceMount className="flex flex-col gap-5 data-[state=inactive]:hidden">
              <StepIntro>Optional. Change the colors, font, buttons and layout of the look you picked. Skip this step if you like it as it is.</StepIntro>
              <DesignCustomizer key={`custom-${seed.version}`} initial={seed.custom} saved={saved ? saved.custom : undefined} products={products.map((product) => ({ slug: product.slug, title: product.title }))} />
            </TabsContent>
            <TabsContent value="sections" forceMount className="flex flex-col gap-5 data-[state=inactive]:hidden">
              <StepIntro>Your products are always on the page. Add more around them, like a few words about you, a video, reviews or questions buyers ask.</StepIntro>
              <PageSectionsEditor products={products.map((product) => ({ slug: product.slug, title: product.title }))} key={`sections-${seed.version}`} initial={seed.blocks} saved={saved ? saved.blocks : undefined} />
            </TabsContent>
          </div>
        </Tabs>

        <aside aria-label="Live preview" data-tour="design-preview" className="hidden lg:sticky lg:top-[9.5rem] lg:block">
          <div className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-4">
            <LiveStorePreview store={shown} products={products} maxHeight="calc(100dvh - 16rem)" scroll />
            <p className="text-center text-xs text-mute">Scroll inside the preview to see your whole page.</p>
          </div>
        </aside>
      </div>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-[min(1100px,calc(100vw-2rem))]">
          <DialogHeader>
            <DialogTitle>Preview</DialogTitle>
            <DialogDescription>{unsaved ? "Your unsaved design. Save to publish it." : "How your store page looks to visitors."}</DialogDescription>
          </DialogHeader>
          <LiveStorePreview store={shown} products={products} maxHeight="70dvh" scroll />
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** One plain sentence at the top of a step: what it does and whether it is needed. */
function StepIntro({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-lg bg-blue-soft px-3 py-2 text-sm text-ink">
      <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-blue" />
      <span>{children}</span>
    </p>
  );
}
