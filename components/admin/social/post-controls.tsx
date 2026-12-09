"use client";

import { Check, Copy, ExternalLink, Pencil, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { type PostFormState } from "@/components/admin/social/form-state";
import { FormDialog, FormProblem, RowMenu, withoutFieldError, type PersonOption } from "@/components/admin/social/social-shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormField, describedBy } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { deleteSocialPostAction, saveSocialPostAction, setSocialPlatformAction } from "@/lib/social/actions";
import {
  CONTENT_TYPE_LABELS,
  CONTENT_TYPES,
  PLATFORM_STATUS_LABELS,
  PLATFORM_STATUSES,
  SOCIAL_LIMITS,
  SOCIAL_PLATFORM_LABELS,
  SOCIAL_PLATFORMS,
  SOCIAL_THEMES,
  OVERALL_STATUS_LABELS,
  overallStatus,
  weekdayOf,
  type ContentType,
  type OverallStatus,
  type PlatformStatus,
  type SocialPlatform,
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

const OVERALL_TONE: Record<OverallStatus, "live" | "danger" | "testMode" | "soon" | "draft"> = { done: "live", late: "danger", scheduled: "testMode", in_progress: "soon", todo: "draft" };

/** One platform in the detail view: its status saves as soon as it changes; the link has its own Save. */
function PlatformRow({ postId, platform, status, link, onStatus, onSaved }: { postId: string; platform: SocialPlatform; status: PlatformStatus; link: string; onStatus: (status: PlatformStatus) => void; onSaved: () => void }) {
  const [draft, setDraft] = useState(link);
  const [saved, setSaved] = useState(link);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const label = SOCIAL_PLATFORM_LABELS[platform];

  const save = (next: { status: PlatformStatus; link?: string }, done: string) =>
    start(async () => {
      setProblem(null);
      setNote(null);
      const result = await setSocialPlatformAction({ id: postId, platform, ...next });
      if (!result.ok) {
        setProblem(result.error);
        return;
      }
      if (next.link !== undefined) setSaved(next.link.trim());
      setNote(done);
      onSaved();
    });

  const changeStatus = (value: string) => {
    const previous = status;
    onStatus(value as PlatformStatus);
    start(async () => {
      setProblem(null);
      setNote(null);
      const result = await setSocialPlatformAction({ id: postId, platform, status: value });
      if (!result.ok) {
        onStatus(previous);
        setProblem(result.error);
        return;
      }
      setNote("Status saved.");
      onSaved();
    });
  };

  return (
    <div className="flex flex-col gap-2 border-b border-line py-3 last:border-b-0">
      <div className="grid items-center gap-2 sm:grid-cols-[7rem_11rem_1fr]">
        <span className="text-sm font-semibold">{label}</span>
        <ChoiceSelect id={`detail-status-${platform}`} aria-label={`${label} status`} value={status} onValueChange={changeStatus} options={statusOptions} disabled={pending} />
        <div className="flex gap-2">
          <Input
            id={`detail-link-${platform}`}
            aria-label={`${label} link`}
            placeholder="Posted link (optional)"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={SOCIAL_LIMITS.link}
            inputMode="url"
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? `detail-problem-${platform}` : undefined}
          />
          {draft.trim() !== saved ? (
            <Button type="button" variant="secondary" onClick={() => save({ status, link: draft }, "Link saved.")} loading={pending}>
              Save link
            </Button>
          ) : (
            saved && (
              <Button asChild variant="ghost" size="icon">
                <a href={saved} target="_blank" rel="noopener noreferrer" aria-label={`Open the ${label} post`}>
                  <ExternalLink aria-hidden="true" className="size-5" />
                </a>
              </Button>
            )
          )}
        </div>
      </div>
      {problem && (
        <p id={`detail-problem-${platform}`} role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}
      {note && !problem && (
        <p role="status" className="text-sm text-mute">
          {note}
        </p>
      )}
    </div>
  );
}

function CopyBlock({ label, text }: { label: string; text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  return (
    <section className="flex flex-col gap-2" aria-label={label}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{label}</h3>
        {text && (
          <Button type="button" variant="ghost" size="sm" onClick={copy}>
            {copied ? <Check aria-hidden="true" className="size-4" /> : <Copy aria-hidden="true" className="size-4" />}
            {copied ? "Copied" : "Copy"}
          </Button>
        )}
      </div>
      <p className="rounded-md border border-line bg-bg-subtle p-3 text-sm whitespace-pre-wrap">{text || <span className="text-mute">Not written yet.</span>}</p>
    </section>
  );
}

/**
 * The post's ID in the calendar opens everything about it (D-156): details, captions to copy, and
 * each platform's status and link, saved right there. "Edit post" opens the full form.
 */
export function PostDetails({ id, form, people, today }: { id: string; form: PostFormState; people: PersonOption[]; today: string }) {
  const router = useRouter();
  const [open, setOpenState] = useState(false);
  const [changed, setChanged] = useState(false);
  // The calendar refreshes once the dialog closes, so a post that just became Done can leave the
  // filtered list without closing the dialog under the user.
  const setOpen = (next: boolean) => {
    setOpenState(next);
    if (!next && changed) {
      setChanged(false);
      router.refresh();
    }
  };
  const [editing, setEditing] = useState(false);
  const [statuses, setStatuses] = useState(form.platforms);
  const [lastForm, setLastForm] = useState(form);
  if (lastForm !== form) {
    setLastForm(form);
    setStatuses(form.platforms);
  }
  const overall = overallStatus({ postDate: form.postDate, platforms: statuses }, today);
  const assignee = form.assignee ? (people.find((person) => person.id === form.assignee)?.name ?? "Removed user") : "Nobody yet";
  const facts: [string, string][] = [
    ["Post date", `${weekdayOf(form.postDate)} ${form.postDate}${form.postTime ? `, ${form.postTime} IST` : ""}`],
    ["Prepare by", form.prepareBy || "Not set"],
    ["Type", CONTENT_TYPE_LABELS[form.type]],
    ["Theme", form.theme],
    ["Video file", form.videoFile || "Not set"],
    ["Assigned to", assignee],
    ["Founder approval", form.approved ? "Approved" : "Not yet"],
  ];

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-sm font-mono text-sm font-semibold text-blue underline underline-offset-4 hover:text-blue-hover focus-visible:ring-2 focus-visible:ring-blue focus-visible:outline-none"
        aria-label={`Open ${form.code}: ${form.title}`}
      >
        {form.code}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[720px]">
          <DialogHeader>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-semibold text-mute">{form.code}</span>
              <Badge variant={OVERALL_TONE[overall]}>{OVERALL_STATUS_LABELS[overall]}</Badge>
            </div>
            <DialogTitle>{form.title}</DialogTitle>
            <DialogDescription>Change a platform&apos;s status here; it saves right away.</DialogDescription>
          </DialogHeader>

          <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            {facts.map(([term, value]) => (
              <div key={term} className="flex justify-between gap-3 border-b border-line pb-2 sm:block sm:border-0 sm:pb-0">
                <dt className="text-mute">{term}</dt>
                <dd className="font-medium">{value}</dd>
              </div>
            ))}
          </dl>

          <section aria-label="Platforms" className="flex flex-col">
            <h3 className="text-sm font-semibold">Platforms</h3>
            {SOCIAL_PLATFORMS.map((platform) => (
              <PlatformRow key={platform} postId={id} platform={platform} status={statuses[platform]} link={form.links[platform]} onStatus={(status) => setStatuses((current) => ({ ...current, [platform]: status }))} onSaved={() => setChanged(true)} />
            ))}
          </section>

          <CopyBlock label="Caption (Instagram / Facebook)" text={form.caption} />
          <CopyBlock label="Caption (X)" text={form.captionX} />
          {form.notes && <CopyBlock label="Notes" text={form.notes} />}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Close
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setOpenState(false);
                setEditing(true);
              }}
            >
              <Pencil aria-hidden="true" className="size-4" />
              Edit post
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <PostDialog open={editing} onOpenChange={(next) => {
          setEditing(next);
          if (!next && changed) {
            setChanged(false);
            router.refresh();
          }
        }} initial={form} postId={id} people={people} />
    </>
  );
}
