"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { type PostFormState } from "@/components/admin/social/form-state";
import { FormDialog, FormProblem, RowMenu, withoutFieldError, type PersonOption } from "@/components/admin/social/social-shared";
import { Button } from "@/components/ui/button";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { FormField, describedBy } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { deleteSocialPostAction, saveSocialPostAction } from "@/lib/social/actions";
import {
  CONTENT_TYPE_LABELS,
  CONTENT_TYPES,
  PLATFORM_STATUS_LABELS,
  PLATFORM_STATUSES,
  SOCIAL_LIMITS,
  SOCIAL_PLATFORM_LABELS,
  SOCIAL_PLATFORMS,
  SOCIAL_THEMES,
  type ContentType,
  type PlatformStatus,
  type SocialTheme,
} from "@/lib/social/rules";
import { errorFor, type Result } from "@/lib/result";

// Calendar tab controls (D-156): add or edit one planned post. The server checks everything again.

const typeOptions = CONTENT_TYPES.map((value) => ({ value, label: CONTENT_TYPE_LABELS[value] }));
const themeOptions = SOCIAL_THEMES.map((value) => ({ value, label: value }));
const statusOptions = PLATFORM_STATUSES.map((value) => ({ value, label: PLATFORM_STATUS_LABELS[value] }));

function PostDialog({ open, onOpenChange, initial, postId, people }: { open: boolean; onOpenChange: (open: boolean) => void; initial: PostFormState; postId?: string; people: PersonOption[] }) {
  const router = useRouter();
  const [form, setForm] = useState(initial);
  const [lastInitial, setLastInitial] = useState(initial);
  const [result, setResult] = useState<Result<unknown> | null>(null);
  const [pending, start] = useTransition();
  if (lastInitial !== initial) {
    setLastInitial(initial);
    setForm(initial);
    setResult(null);
  }
  const failed = result && !result.ok ? result : null;
  const error = (field: string) => errorFor(failed, field);
  const set = <K extends keyof PostFormState>(key: K, value: PostFormState[K], errorKey: string = key) => {
    setForm((current) => ({ ...current, [key]: value }));
    setResult((current) => withoutFieldError(current, errorKey));
  };
  const save = () =>
    start(async () => {
      const saved = await saveSocialPostAction({ id: postId, post: form });
      setResult(saved);
      if (!saved.ok) return;
      onOpenChange(false);
      router.refresh();
    });

  const text = (key: "code" | "title" | "videoFile", label: string, max: number, hint?: string) => {
    const id = `post-${key}`;
    return (
      <FormField id={id} label={label} error={error(key)} hint={hint}>
        <Input id={id} value={form[key]} onChange={(event) => set(key, event.target.value)} maxLength={max} aria-invalid={error(key) ? true : undefined} aria-describedby={describedBy(id, error(key), hint)} />
      </FormField>
    );
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={postId ? `Edit ${initial.code}` : "Add a post"} description="One post on the calendar. Every change is kept in the audit log." formId="social-post-form" saveLabel={postId ? "Save post" : "Add post"} pending={pending} onSubmit={save} wide>
      <div className="grid gap-4 sm:grid-cols-[8rem_1fr]">
        {text("code", "ID", SOCIAL_LIMITS.code)}
        {text("title", "Title", SOCIAL_LIMITS.title)}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField id="post-date" label="Post date" error={error("postDate")}>
          <Input id="post-date" type="date" value={form.postDate} onChange={(event) => set("postDate", event.target.value)} aria-invalid={error("postDate") ? true : undefined} aria-describedby={describedBy("post-date", error("postDate"))} />
        </FormField>
        <FormField id="post-time" label="Time (IST, optional)" error={error("postTime")}>
          <Input id="post-time" type="time" value={form.postTime} onChange={(event) => set("postTime", event.target.value)} aria-invalid={error("postTime") ? true : undefined} aria-describedby={describedBy("post-time", error("postTime"))} />
        </FormField>
        <FormField id="post-prepare" label="Prepare by (optional)" error={error("prepareBy")}>
          <Input id="post-prepare" type="date" value={form.prepareBy} onChange={(event) => set("prepareBy", event.target.value)} aria-invalid={error("prepareBy") ? true : undefined} aria-describedby={describedBy("post-prepare", error("prepareBy"))} />
        </FormField>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField id="post-type" label="Type">
          <ChoiceSelect id="post-type" value={form.type} onValueChange={(value) => set("type", value as ContentType)} options={typeOptions} />
        </FormField>
        <FormField id="post-theme" label="Theme">
          <ChoiceSelect id="post-theme" value={form.theme} onValueChange={(value) => set("theme", value as SocialTheme)} options={themeOptions} />
        </FormField>
        <FormField id="post-assignee" label="Assigned to" error={error("assignee")}>
          <ChoiceSelect id="post-assignee" value={form.assignee} onValueChange={(value) => set("assignee", value)} options={[{ value: "", label: "Nobody yet" }, ...people.map((person) => ({ value: person.id, label: person.name }))]} invalid={Boolean(error("assignee"))} />
        </FormField>
      </div>
      {text("videoFile", "Video file (optional)", SOCIAL_LIMITS.videoFile, "The file name, like reel-7.mp4.")}

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-sm font-semibold">Platforms</legend>
        {SOCIAL_PLATFORMS.map((platform) => {
          const linkId = `post-link-${platform}`;
          return (
            <div key={platform} className="grid items-start gap-2 sm:grid-cols-[7rem_10rem_1fr]">
              <span className="pt-2.5 text-sm font-medium">{SOCIAL_PLATFORM_LABELS[platform]}</span>
              <ChoiceSelect
                id={`post-status-${platform}`}
                aria-label={`${SOCIAL_PLATFORM_LABELS[platform]} status`}
                value={form.platforms[platform]}
                onValueChange={(value) => set("platforms", { ...form.platforms, [platform]: value as PlatformStatus }, "platforms")}
                options={statusOptions}
              />
              <Input
                  id={linkId}
                  aria-label={`${SOCIAL_PLATFORM_LABELS[platform]} link`}
                  placeholder="Posted link (optional)"
                  value={form.links[platform]}
                  onChange={(event) => set("links", { ...form.links, [platform]: event.target.value }, "links")}
                  maxLength={SOCIAL_LIMITS.link}
                  inputMode="url"
                  aria-invalid={error("links") ? true : undefined}
                  aria-describedby={error("links") ? "post-links-error" : undefined}
                />
            </div>
          );
        })}
        {error("links") && (
          <p id="post-links-error" className="text-sm text-danger">
            {error("links")}
          </p>
        )}
      </fieldset>

      <FormField id="post-caption" label="Caption (Instagram / Facebook)" error={error("caption")}>
        <Textarea id="post-caption" rows={4} value={form.caption} onChange={(event) => set("caption", event.target.value)} maxLength={SOCIAL_LIMITS.caption} aria-describedby={describedBy("post-caption", error("caption"))} />
      </FormField>
      <FormField id="post-caption-x" label="Caption (X)" error={error("captionX")} hint={`${form.captionX.length}/${SOCIAL_LIMITS.captionX}`}>
        <Textarea id="post-caption-x" rows={3} value={form.captionX} onChange={(event) => set("captionX", event.target.value)} maxLength={SOCIAL_LIMITS.captionX} aria-describedby={describedBy("post-caption-x", error("captionX"), "count")} />
      </FormField>
      <label className="flex items-center gap-3 text-sm font-medium">
        <Switch checked={form.approved} onCheckedChange={(checked) => set("approved", checked)} />
        Approved by the founder
      </label>
      <FormField id="post-notes" label="Notes (optional)" error={error("notes")}>
        <Textarea id="post-notes" rows={2} value={form.notes} onChange={(event) => set("notes", event.target.value)} maxLength={SOCIAL_LIMITS.notes} />
      </FormField>
      <FormProblem result={result} />
    </FormDialog>
  );
}

export type { PostFormState };

export function AddPostButton({ initial, people }: { initial: PostFormState; people: PersonOption[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}>
        <Plus aria-hidden="true" className="size-5" />
        Add post
      </Button>
      <PostDialog open={open} onOpenChange={setOpen} initial={initial} people={people} />
    </>
  );
}

export function PostMenu({ id, form, people }: { id: string; form: PostFormState; people: PersonOption[] }) {
  const [editing, setEditing] = useState(false);
  return (
    <>
      <RowMenu label={`${form.code}: ${form.title}`} what="Its numbers on the Performance tab are deleted too. Tasks linked to it stay, without the link." onEdit={() => setEditing(true)} onDelete={() => deleteSocialPostAction({ id })} />
      <PostDialog open={editing} onOpenChange={setEditing} initial={form} postId={id} people={people} />
    </>
  );
}
