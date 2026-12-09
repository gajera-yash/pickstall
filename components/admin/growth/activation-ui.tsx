"use client";

import { Ban, Send, SkipForward, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { callAction } from "@/lib/action-call";
import { saveNudgeAction, sendNudgeAction, setAutoSendAction, skipNudgeAction, stopStoreAction, writeDueNudgesAction } from "@/lib/marketing/activation/actions";
import { NUDGE_LIMITS } from "@/lib/marketing/activation/rules";

// The activation coach screen (D-157): drafts the founder reads, edits and sends; every action is
// checked again on the server.

type Message = { kind: "success" | "error"; text: string } | null;
type ActionResult = { ok: true; data: { message: string } } | { ok: false; error: string };

function Note({ message }: { message: Message }) {
  if (!message) return null;
  return (
    <Alert variant={message.kind === "success" ? "success" : "error"} role={message.kind === "error" ? "alert" : "status"}>
      <AlertDescription>{message.text}</AlertDescription>
    </Alert>
  );
}

function useRun() {
  const router = useRouter();
  const [message, setMessage] = useState<Message>(null);
  const [pending, start] = useTransition();
  const run = (action: () => Promise<ActionResult>) =>
    start(async () => {
      setMessage(null);
      const result = await callAction(action);
      setMessage(result.ok ? { kind: "success", text: result.data.message } : { kind: "error", text: result.error });
      if (result.ok) router.refresh();
    });
  return { message, pending, run };
}

export function AutoSendSwitch({ initial }: { initial: boolean }) {
  const [on, setOn] = useState(initial);
  const { message, pending, run } = useRun();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <Label htmlFor="coach-auto">Send nudges on their own</Label>
          <p className="text-xs text-mute">Off: drafts wait here for you. On: at 10:00 India time every due nudge is written and sent. Turn it on after you have sent 10 to 15 yourself.</p>
        </div>
        <Switch
          id="coach-auto"
          checked={on}
          disabled={pending}
          onCheckedChange={(next) => {
            setOn(next);
            run(() => setAutoSendAction({ on: next }));
          }}
        />
      </div>
      <Note message={message} />
    </div>
  );
}

export function WriteDueButton() {
  const { message, pending, run } = useRun();
  return (
    <div className="flex flex-col items-start gap-2">
      <Button type="button" size="sm" loading={pending} onClick={() => run(() => writeDueNudgesAction())}>
        <Sparkles aria-hidden="true" className="size-4" />
        Write due drafts now
      </Button>
      <Note message={message} />
    </div>
  );
}

export type DraftView = { id: string; number: 1 | 2; subject: string; body: string; writer: "template" | "groq"; model: string | null; note: string | null };

/** One draft: edit, save, send or skip. */
export function NudgeDraft({ draft }: { draft: DraftView }) {
  const [subject, setSubject] = useState(draft.subject);
  const [body, setBody] = useState(draft.body);
  const { message, pending, run } = useRun();
  const changed = subject !== draft.subject || body !== draft.body;
  return (
    <div className="flex flex-col gap-3 rounded-md border border-line bg-bg-subtle p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="draft">{draft.number === 1 ? "First nudge" : "Second nudge"}</Badge>
        <Badge variant={draft.writer === "template" ? "draft" : "soon"}>{draft.writer === "template" ? "Template" : `AI · ${draft.model ?? draft.writer}`}</Badge>
      </div>
      {draft.note && <p className="text-xs text-warning">{draft.note}</p>}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`subject-${draft.id}`}>Subject</Label>
        <Input id={`subject-${draft.id}`} value={subject} maxLength={NUDGE_LIMITS.subject} onChange={(event) => setSubject(event.target.value)} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`body-${draft.id}`}>Email</Label>
        <Textarea id={`body-${draft.id}`} value={body} rows={9} maxLength={NUDGE_LIMITS.body} onChange={(event) => setBody(event.target.value)} />
        <span className="text-xs text-mute">
          {body.length} / {NUDGE_LIMITS.body} characters. A button to the right step and a &quot;no more tips&quot; link are added below it.
        </span>
      </div>
      <Note message={message} />
      <div className="flex flex-wrap gap-2">
        {changed && (
          <Button type="button" size="sm" variant="secondary" loading={pending} onClick={() => run(() => saveNudgeAction({ nudgeId: draft.id, subject, body }))}>
            Save changes
          </Button>
        )}
        <Button type="button" size="sm" loading={pending} disabled={changed} onClick={() => run(() => sendNudgeAction({ nudgeId: draft.id }))}>
          <Send aria-hidden="true" className="size-4" />
          Send
        </Button>
        <Button type="button" size="sm" variant="ghost" loading={pending} onClick={() => run(() => skipNudgeAction({ nudgeId: draft.id }))}>
          <SkipForward aria-hidden="true" className="size-4" />
          Skip
        </Button>
      </div>
      {changed && <p className="text-xs text-mute">Save your changes before sending.</p>}
    </div>
  );
}

export function StopStoreButton({ storeId, storeName }: { storeId: string; storeName: string }) {
  const { message, pending, run } = useRun();
  return (
    <div className="flex flex-col items-start gap-2">
      <Button type="button" size="sm" variant="ghost" loading={pending} onClick={() => run(() => stopStoreAction({ storeId }))}>
        <Ban aria-hidden="true" className="size-4" />
        Never nudge<span className="sr-only"> {storeName}</span>
      </Button>
      <Note message={message} />
    </div>
  );
}
