"use client";

import { Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { setThreadStatusAction, teamReplyAction } from "@/lib/support/admin-actions";
import { SAVED_REPLIES, SUPPORT_BODY_MAX, type SupportStatus } from "@/lib/support/rules";

/** The team's reply box (D-163): saved replies to start from, Send, Send and close, and the chat's state. */
export function SupportReply({ threadId, status }: { threadId: string; status: SupportStatus }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function send(close: boolean) {
    if (body.trim().length < 2) return setError("Write a reply first.");
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const result = await teamReplyAction({ threadId, body, close });
      if (!result.ok) return setError(result.error);
      setBody("");
      setNotice(close ? "Sent and closed. The creator got an email." : "Sent. The creator got an email.");
      router.refresh();
    });
  }

  function setStatus(next: SupportStatus) {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const result = await setThreadStatusAction({ threadId, status: next });
      if (!result.ok) return setError(result.error);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold tracking-wide text-mute uppercase">Saved replies</span>
        {SAVED_REPLIES.map((reply) => (
          <Button key={reply.label} type="button" variant="secondary" size="sm" onClick={() => setBody((current) => (current.trim() ? `${current.trimEnd()}\n\n${reply.body}` : reply.body))}>
            {reply.label}
          </Button>
        ))}
      </div>
      <label htmlFor="team-reply" className="text-sm font-semibold">
        Reply to the creator
      </label>
      <Textarea id="team-reply" value={body} onChange={(event) => setBody(event.target.value)} rows={6} maxLength={SUPPORT_BODY_MAX} aria-describedby={error ? "team-reply-error" : undefined} />
      <p className="text-xs text-mute">
        Plain text. The creator sees it as &quot;Pickstall team&quot;, in their chat, their bell and by email. {body.length.toLocaleString("en")}/{SUPPORT_BODY_MAX.toLocaleString("en")}
      </p>
      {error && (
        <p id="team-reply-error" role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm text-mint">
          {notice}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => send(false)} disabled={pending}>
          <Send aria-hidden="true" className="size-4" />
          Send
        </Button>
        <Button type="button" variant="secondary" onClick={() => send(true)} disabled={pending}>
          Send and close
        </Button>
        {status === "closed" ? (
          <Button type="button" variant="ghost" onClick={() => setStatus("open")} disabled={pending}>
            Reopen
          </Button>
        ) : (
          <Button type="button" variant="ghost" onClick={() => setStatus("closed")} disabled={pending}>
            Close without reply
          </Button>
        )}
      </div>
    </div>
  );
}
