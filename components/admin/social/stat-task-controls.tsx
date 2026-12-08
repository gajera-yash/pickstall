"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { blankTask, STAT_NUMBERS as NUMBERS, type StatFormState, type TaskFormState } from "@/components/admin/social/form-state";
import { FormDialog, FormProblem, RowMenu, withoutFieldError, type PersonOption, type PostOption } from "@/components/admin/social/social-shared";
import { Button } from "@/components/ui/button";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { FormField, describedBy } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { errorFor, type Result } from "@/lib/result";
import { deleteSocialStatAction, deleteSocialTaskAction, importTrackerAction, saveSocialStatAction, saveSocialTaskAction } from "@/lib/social/actions";
import {
  SOCIAL_LIMITS,
  SOCIAL_PLATFORM_LABELS,
  SOCIAL_PLATFORMS,
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  TASK_STATUSES,
  type SocialPlatform,
  type TaskPriority,
  type TaskStatus,
} from "@/lib/social/rules";

// Performance and Tasks tab controls (D-156), plus the owner's one-time Excel import.

const postOptions = (posts: PostOption[], empty: string) => [{ value: "", label: empty }, ...posts.map((post) => ({ value: post.id, label: `${post.code}: ${post.title}` }))];

function useSave<T>(save: (form: T) => Promise<Result<unknown>>, onDone: () => void) {
  const router = useRouter();
  const [result, setResult] = useState<Result<unknown> | null>(null);
  const [pending, start] = useTransition();
  const run = (form: T) =>
    start(async () => {
      const saved = await save(form);
      setResult(saved);
      if (!saved.ok) return;
      onDone();
      router.refresh();
    });
  return { result, setResult, pending, run };
}

function StatDialog({ open, onOpenChange, initial, statId, posts }: { open: boolean; onOpenChange: (open: boolean) => void; initial: StatFormState; statId?: string; posts: PostOption[] }) {
  const [form, setForm] = useState(initial);
  const [lastInitial, setLastInitial] = useState(initial);
  const { result, setResult, pending, run } = useSave((stat: StatFormState) => saveSocialStatAction({ id: statId, stat }), () => onOpenChange(false));
  if (lastInitial !== initial) {
    setLastInitial(initial);
    setForm(initial);
    setResult(null);
  }
  const failed = result && !result.ok ? result : null;
  const error = (field: string) => errorFor(failed, field);
  const set = <K extends keyof StatFormState>(key: K, value: StatFormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setResult((current) => withoutFieldError(current, key));
  };
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={statId ? "Edit numbers" : "Add numbers"} description="One post on one platform, about 7 days after posting." formId="social-stat-form" saveLabel={statId ? "Save numbers" : "Add numbers"} pending={pending} onSubmit={() => run(form)}>
      <FormField id="stat-post" label="Post" error={error("postId")}>
        <ChoiceSelect id="stat-post" value={form.postId} onValueChange={(value) => set("postId", value)} options={postOptions(posts, "Pick a post")} invalid={Boolean(error("postId"))} />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="stat-platform" label="Platform">
          <ChoiceSelect id="stat-platform" value={form.platform} onValueChange={(value) => set("platform", value as SocialPlatform)} options={SOCIAL_PLATFORMS.map((value) => ({ value, label: SOCIAL_PLATFORM_LABELS[value] }))} />
        </FormField>
        <FormField id="stat-checked" label="Date checked" error={error("checkedOn")}>
          <Input id="stat-checked" type="date" value={form.checkedOn} onChange={(event) => set("checkedOn", event.target.value)} aria-invalid={error("checkedOn") ? true : undefined} aria-describedby={describedBy("stat-checked", error("checkedOn"))} />
        </FormField>
      </div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {NUMBERS.map(([key, label]) => (
          <FormField key={key} id={`stat-${key}`} label={label} error={error(key)}>
            <Input id={`stat-${key}`} type="number" min={0} step={1} inputMode="numeric" value={form[key]} onChange={(event) => set(key, event.target.value)} aria-invalid={error(key) ? true : undefined} aria-describedby={describedBy(`stat-${key}`, error(key))} />
          </FormField>
        ))}
      </div>
      <FormField id="stat-notes" label="Notes (optional)">
        <Textarea id="stat-notes" rows={2} value={form.notes} onChange={(event) => set("notes", event.target.value)} maxLength={SOCIAL_LIMITS.notes} />
      </FormField>
      <FormProblem result={result} />
    </FormDialog>
  );
}

export function AddStatButton({ initial, posts }: { initial: StatFormState; posts: PostOption[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" onClick={() => setOpen(true)} disabled={posts.length === 0}>
        <Plus aria-hidden="true" className="size-5" />
        Add numbers
      </Button>
      <StatDialog open={open} onOpenChange={setOpen} initial={initial} posts={posts} />
    </>
  );
}

export function StatMenu({ id, label, form, posts }: { id: string; label: string; form: StatFormState; posts: PostOption[] }) {
  const [editing, setEditing] = useState(false);
  return (
    <>
      <RowMenu label={label} what="This row of numbers is removed from the totals." onEdit={() => setEditing(true)} onDelete={() => deleteSocialStatAction({ id })} />
      <StatDialog open={editing} onOpenChange={setEditing} initial={form} statId={id} posts={posts} />
    </>
  );
}

function TaskDialog({ open, onOpenChange, initial, taskId, posts, people }: { open: boolean; onOpenChange: (open: boolean) => void; initial: TaskFormState; taskId?: string; posts: PostOption[]; people: PersonOption[] }) {
  const [form, setForm] = useState(initial);
  const [lastInitial, setLastInitial] = useState(initial);
  const { result, setResult, pending, run } = useSave((task: TaskFormState) => saveSocialTaskAction({ id: taskId, task }), () => onOpenChange(false));
  if (lastInitial !== initial) {
    setLastInitial(initial);
    setForm(initial);
    setResult(null);
  }
  const failed = result && !result.ok ? result : null;
  const error = (field: string) => errorFor(failed, field);
  const set = <K extends keyof TaskFormState>(key: K, value: TaskFormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setResult((current) => withoutFieldError(current, key));
  };
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={taskId ? "Edit task" : "Add a task"} description="Anything that is not a single post: replies, checks, filling in numbers." formId="social-task-form" saveLabel={taskId ? "Save task" : "Add task"} pending={pending} onSubmit={() => run(form)}>
      <FormField id="task-title" label="Task" error={error("title")}>
        <Input id="task-title" value={form.title} onChange={(event) => set("title", event.target.value)} maxLength={SOCIAL_LIMITS.task} aria-invalid={error("title") ? true : undefined} aria-describedby={describedBy("task-title", error("title"))} />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="task-assignee" label="Assigned to" error={error("assignee")}>
          <ChoiceSelect id="task-assignee" value={form.assignee} onValueChange={(value) => set("assignee", value)} options={[{ value: "", label: "Nobody yet" }, ...people.map((person) => ({ value: person.id, label: person.name }))]} invalid={Boolean(error("assignee"))} />
        </FormField>
        <FormField id="task-post" label="Post (optional)" error={error("postId")}>
          <ChoiceSelect id="task-post" value={form.postId} onValueChange={(value) => set("postId", value)} options={postOptions(posts, "No post")} invalid={Boolean(error("postId"))} />
        </FormField>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField id="task-priority" label="Priority">
          <ChoiceSelect id="task-priority" value={form.priority} onValueChange={(value) => set("priority", value as TaskPriority)} options={TASK_PRIORITIES.map((value) => ({ value, label: TASK_PRIORITY_LABELS[value] }))} />
        </FormField>
        <FormField id="task-due" label="Due date (optional)" error={error("dueDate")}>
          <Input id="task-due" type="date" value={form.dueDate} onChange={(event) => set("dueDate", event.target.value)} aria-invalid={error("dueDate") ? true : undefined} aria-describedby={describedBy("task-due", error("dueDate"))} />
        </FormField>
        <FormField id="task-status" label="Status">
          <ChoiceSelect id="task-status" value={form.status} onValueChange={(value) => set("status", value as TaskStatus)} options={TASK_STATUSES.map((value) => ({ value, label: TASK_STATUS_LABELS[value] }))} />
        </FormField>
      </div>
      <FormField id="task-notes" label="Notes (optional)">
        <Textarea id="task-notes" rows={2} value={form.notes} onChange={(event) => set("notes", event.target.value)} maxLength={SOCIAL_LIMITS.notes} />
      </FormField>
      <FormProblem result={result} />
    </FormDialog>
  );
}

export function AddTaskButton({ posts, people }: { posts: PostOption[]; people: PersonOption[] }) {
  const [open, setOpen] = useState(false);
  const [initial] = useState(blankTask);
  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}>
        <Plus aria-hidden="true" className="size-5" />
        Add task
      </Button>
      <TaskDialog open={open} onOpenChange={setOpen} initial={initial} posts={posts} people={people} />
    </>
  );
}

export function TaskMenu({ id, form, posts, people }: { id: string; form: TaskFormState; posts: PostOption[]; people: PersonOption[] }) {
  const [editing, setEditing] = useState(false);
  return (
    <>
      <RowMenu label={`"${form.title}"`} what="The task is removed for good." onEdit={() => setEditing(true)} onDelete={() => deleteSocialTaskAction({ id })} />
      <TaskDialog open={editing} onOpenChange={setEditing} initial={form} taskId={id} posts={posts} people={people} />
    </>
  );
}

/** Owner only: brings the Excel tracker's posts and tasks in once. */
export function ImportTrackerButton() {
  const router = useRouter();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const run = () =>
    start(async () => {
      const result = await importTrackerAction();
      if (!result.ok) {
        setMessage({ ok: false, text: result.error });
        return;
      }
      const { posts, tasks } = result.data;
      setMessage({ ok: true, text: posts + tasks === 0 ? "Everything from the tracker is already here." : `Imported ${posts} ${posts === 1 ? "post" : "posts"} and ${tasks} ${tasks === 1 ? "task" : "tasks"}.` });
      router.refresh();
    });
  return (
    <div className="flex flex-col items-end gap-1">
      <Button type="button" variant="secondary" onClick={run} loading={pending}>
        Import from Excel tracker
      </Button>
      {message && (
        <p role="status" className={message.ok ? "text-sm text-mute" : "text-sm text-danger"}>
          {message.text}
        </p>
      )}
    </div>
  );
}
