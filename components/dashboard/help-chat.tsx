"use client";

import { ArrowLeft, ChevronRight, LifeBuoy, Send, Sparkles } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { SUPPORT_EMAIL } from "@/lib/config";
import { timeAgo } from "@/lib/notifications/time";
import { askHelpAction, openThreadAction, sendCreatorMessageAction, startThreadAction, supportHomeAction, supportPulseAction, type HelpAnswer } from "@/lib/support/actions";
import { CREATOR_STATUS_LABELS, SUPPORT_BODY_MAX, threadStamp } from "@/lib/support/rules";
import type { CreatorThread, ThreadSummary } from "@/lib/support/store";
import { cn } from "@/lib/utils";

// The creator help chat (D-163): a Help button on every dashboard page. The creator writes the
// problem, sees matching help articles and an AI answer from them, and can send it to the Pickstall
// team. Team replies show here, in the bell and by email. `?help=<chat id>` opens that chat.

type View = { name: "home" } | { name: "answers"; question: string; answer: HelpAnswer | null } | { name: "thread"; thread: CreatorThread | null; id: string };

/** How often an open chat checks for new messages, and how often the Help button checks its count. */
const LIVE_MS = 3_000;
const BUTTON_MS = 30_000;

function paragraphs(text: string) {
  return text.split(/\n{2,}/).map((part, index) => (
    <p key={index} className="whitespace-pre-wrap">
      {part}
    </p>
  ));
}

export function HelpChat() {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>({ name: "home" });
  const [threads, setThreads] = useState<ThreadSummary[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // "Now" for the "5 min ago" labels, refreshed whenever data loads (never read during render).
  const [now, setNow] = useState(() => Date.now());
  // A notification or email link: /dashboard?help=<chat id> opens that chat (adjusted during render).
  const helpParam = useSearchParams().get("help");
  const [seenParam, setSeenParam] = useState<string | null>(null);
  if (helpParam && helpParam !== seenParam) {
    setSeenParam(helpParam);
    setOpen(true);
    setError(null);
    setView({ name: "thread", thread: null, id: helpParam });
  }

  const loadHome = useCallback(async () => {
    const result = await supportHomeAction();
    if (result.ok) {
      setThreads(result.data.threads);
      setUnread(result.data.unread);
    }
    setNow(Date.now());
  }, []);

  function openThread(id: string) {
    setError(null);
    setView({ name: "thread", thread: null, id });
  }

  // The unread count for the button, once per page load.
  useEffect(() => {
    let current = true;
    void supportHomeAction().then((result) => {
      if (!current || !result.ok) return;
      setThreads(result.data.threads);
      setUnread(result.data.unread);
    });
    return () => {
      current = false;
    };
  }, []);

  // A chat that was just picked: load its messages (this also marks the team's replies read).
  const loadingId = view.name === "thread" && view.thread === null ? view.id : null;
  useEffect(() => {
    if (!loadingId) return;
    let current = true;
    void openThreadAction({ threadId: loadingId }).then((result) => {
      if (!current) return;
      if (result.ok) setView({ name: "thread", thread: result.data, id: loadingId });
      else setError(result.error);
      void loadHome();
    });
    return () => {
      current = false;
    };
  }, [loadingId, loadHome]);

  // Live chat: a cheap "anything new?" check every few seconds while the tab is visible (fast with a
  // chat open, slower for the Help button's count). Messages load only when the stamp changes.
  const openThreadId = open && view.name === "thread" && view.thread ? view.id : null;
  // The state of the chat on screen: a check that finds anything else loads the messages again.
  const shownStamp = view.name === "thread" && view.thread ? threadStamp(view.thread) : null;
  const lastStamp = useRef(shownStamp);
  useEffect(() => {
    lastStamp.current = shownStamp;
  }, [shownStamp]);
  // Keep the newest message in view when one arrives.
  const endRef = useRef<HTMLDivElement>(null);
  const messageCount = view.name === "thread" ? (view.thread?.messages.length ?? 0) : 0;
  useEffect(() => {
    if (messageCount > 0) endRef.current?.scrollIntoView({ block: "end", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [messageCount]);
  useEffect(() => {
    let busy = false;
    const tick = async () => {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const pulse = await supportPulseAction(openThreadId ? { threadId: openThreadId } : {});
        if (!pulse.ok) return;
        setUnread(pulse.data.unread);
        setNow(Date.now());
        if (!openThreadId || !pulse.data.stamp || pulse.data.stamp === lastStamp.current) return;
        lastStamp.current = pulse.data.stamp;
        const result = await openThreadAction({ threadId: openThreadId });
        if (result.ok) setView((current) => (current.name === "thread" && current.id === openThreadId ? { ...current, thread: result.data } : current));
      } finally {
        busy = false;
      }
    };
    const timer = window.setInterval(() => void tick(), openThreadId ? LIVE_MS : BUTTON_MS);
    const onVisible = () => {
      if (!document.hidden) void tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [openThreadId]);

  function onOpenChange(next: boolean) {
    setOpen(next);
    setError(null);
    if (next) void loadHome();
    if (!next && helpParam) router.replace(pathname, { scroll: false });
  }

  function ask() {
    const question = draft.trim();
    if (question.length < 2) return setError("Write your question first.");
    setError(null);
    setView({ name: "answers", question, answer: null });
    startTransition(async () => {
      const result = await askHelpAction({ question });
      if (result.ok) setView({ name: "answers", question, answer: result.data });
      else {
        setError(result.error);
        setView({ name: "answers", question, answer: { articles: [], aiAnswer: null } });
      }
    });
  }

  function sendToTeam(question: string, aiAnswer: string | null) {
    setError(null);
    startTransition(async () => {
      const result = await startThreadAction({ body: question, aiAnswer: aiAnswer ?? undefined, pagePath: pathname });
      if (!result.ok) return setError(result.error);
      setDraft("");
      openThread(result.data.id);
    });
  }

  function reply(threadId: string) {
    const body = draft.trim();
    if (body.length < 2) return setError("Write your message first.");
    setError(null);
    // Show the message at once; the saved chat replaces it when the server answers.
    setDraft("");
    setView((current) =>
      current.name === "thread" && current.thread
        ? { ...current, thread: { ...current.thread, status: "open", lastFrom: "creator", messages: [...current.thread.messages, { id: `sending-${Date.now()}`, from: "creator", body, createdAt: new Date() }] } }
        : current,
    );
    startTransition(async () => {
      const result = await sendCreatorMessageAction({ threadId, body });
      if (!result.ok) {
        setDraft(body);
        setError(result.error);
        const reload = await openThreadAction({ threadId });
        if (reload.ok) setView({ name: "thread", thread: reload.data, id: threadId });
        return;
      }
      setView({ name: "thread", thread: result.data, id: threadId });
      setNow(Date.now());
      void loadHome();
    });
  }

  function goHome() {
    setError(null);
    setDraft("");
    setView({ name: "home" });
    void loadHome();
  }

  return (
    <>
      <button
        type="button"
        onClick={() => onOpenChange(true)}
        className="fixed right-4 bottom-24 z-40 inline-flex min-h-12 items-center gap-2 rounded-full bg-blue px-4 text-sm font-semibold text-on-blue shadow-popover transition-transform duration-(--dur-fast) hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue motion-reduce:transition-none md:right-6 md:bottom-6"
      >
        <LifeBuoy aria-hidden="true" className="size-5" />
        Help
        {unread > 0 && (
          <span className="flex min-w-5 items-center justify-center rounded-full bg-surface px-1.5 text-xs font-bold text-blue tabular-nums">
            {unread}
            <span className="sr-only"> new {unread === 1 ? "reply" : "replies"}</span>
          </span>
        )}
      </button>

      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>{view.name === "thread" ? "Chat with the Pickstall team" : "How can we help?"}</SheetTitle>
            <SheetDescription>{view.name === "thread" ? "We usually reply within a day. You'll get an email too." : "Write your problem. We'll show answers right away, and the team is one tap away."}</SheetDescription>
          </SheetHeader>
          <SheetBody className="flex flex-col gap-4">
            {view.name !== "home" && (
              <button type="button" onClick={goHome} className="inline-flex min-h-11 items-center gap-1 self-start text-sm font-semibold text-mute hover:text-ink">
                <ArrowLeft aria-hidden="true" className="size-4" />
                Back
              </button>
            )}

            {view.name === "home" && (
              <>
                <form
                  className="flex flex-col gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    ask();
                  }}
                >
                  <label htmlFor="help-question" className="text-sm font-semibold">
                    What do you need help with?
                  </label>
                  <Textarea id="help-question" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={SUPPORT_BODY_MAX} rows={4} placeholder="For example: How do I connect PayPal?" aria-describedby={error ? "help-error" : undefined} />
                  {error && (
                    <p id="help-error" role="alert" className="text-sm text-danger">
                      {error}
                    </p>
                  )}
                  <Button type="submit" disabled={pending}>
                    Find answers
                  </Button>
                </form>

                <section aria-labelledby="help-chats" className="flex flex-col gap-2">
                  <h3 id="help-chats" className="text-sm font-semibold">
                    Your chats with the team
                  </h3>
                  {threads === null ? (
                    <Spinner className="size-5 text-mute" />
                  ) : threads.length === 0 ? (
                    <p className="text-sm text-mute">No chats yet.</p>
                  ) : (
                    <ul className="flex flex-col divide-y divide-line rounded-md border border-line">
                      {threads.map((thread) => (
                        <li key={thread.id}>
                          <button type="button" onClick={() => openThread(thread.id)} className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left hover:bg-bg-subtle">
                            <span className="flex min-w-0 flex-1 flex-col">
                              <span className={cn("truncate text-sm", thread.creatorUnread > 0 ? "font-bold" : "font-semibold")}>{thread.subject}</span>
                              <span className="text-xs text-mute">
                                {CREATOR_STATUS_LABELS[thread.status]} · {timeAgo(new Date(thread.lastMessageAt).toISOString(), now)}
                              </span>
                            </span>
                            {thread.creatorUnread > 0 && <Badge variant="live">New reply</Badge>}
                            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-mute" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
                <p className="text-xs text-mute">
                  You can also email us at{" "}
                  <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-blue underline underline-offset-4">
                    {SUPPORT_EMAIL}
                  </a>
                  .
                </p>
              </>
            )}

            {view.name === "answers" && (
              <div className="flex flex-col gap-4" aria-live="polite">
                <div className="rounded-md bg-bg-subtle p-3 text-sm whitespace-pre-wrap">{view.question}</div>
                {view.answer === null ? (
                  <p className="flex items-center gap-2 text-sm text-mute">
                    <Spinner className="size-4" />
                    Looking for answers...
                  </p>
                ) : (
                  <>
                    {view.answer.aiAnswer && (
                      <section aria-label="AI answer" className="flex flex-col gap-2 rounded-md border border-blue/30 bg-blue-soft p-3 text-sm">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue">
                          <Sparkles aria-hidden="true" className="size-3.5" />
                          AI answer from our help articles. It can be wrong.
                        </span>
                        <div className="flex flex-col gap-2">{paragraphs(view.answer.aiAnswer)}</div>
                      </section>
                    )}
                    {view.answer.articles.length > 0 && (
                      <section aria-labelledby="help-articles" className="flex flex-col gap-2">
                        <h3 id="help-articles" className="text-sm font-semibold">
                          Help articles
                        </h3>
                        {view.answer.articles.map((article, index) => (
                          <details key={article.id} open={index === 0 && !view.answer?.aiAnswer} className="group rounded-md border border-line">
                            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm font-semibold">
                              <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-mute transition-transform group-open:rotate-90 motion-reduce:transition-none" />
                              {article.title}
                            </summary>
                            <div className="flex flex-col gap-2 border-t border-line px-3 py-3 text-sm text-ink">
                              {paragraphs(article.body)}
                              {article.href && (
                                <Link href={article.href} onClick={() => setOpen(false)} className="self-start font-semibold text-blue underline underline-offset-4">
                                  {article.linkLabel ?? "Open it"}
                                </Link>
                              )}
                            </div>
                          </details>
                        ))}
                      </section>
                    )}
                    {!view.answer.aiAnswer && view.answer.articles.length === 0 && <p className="text-sm text-mute">We couldn&apos;t find an answer to this. Send it to the team and we&apos;ll help you.</p>}
                    {error && (
                      <p role="alert" className="text-sm text-danger">
                        {error}
                      </p>
                    )}
                    <div className="flex flex-col gap-2 border-t border-line pt-4">
                      <p className="text-sm font-semibold">Did this solve it?</p>
                      <div className="flex flex-wrap gap-2">
                        <Button type="button" variant="secondary" onClick={goHome} disabled={pending}>
                          Yes, thanks
                        </Button>
                        <Button type="button" onClick={() => sendToTeam(view.question, view.answer?.aiAnswer ?? null)} disabled={pending}>
                          <Send aria-hidden="true" className="size-4" />
                          No, send to the Pickstall team
                        </Button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {view.name === "thread" &&
              (view.thread === null ? (
                error ? (
                  <p role="alert" className="text-sm text-danger">
                    {error}
                  </p>
                ) : (
                  <Spinner className="size-5 text-mute" />
                )
              ) : (
                <div className="flex flex-col gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="min-w-0 truncate text-sm font-semibold">{view.thread.subject}</p>
                    <Badge variant={view.thread.status === "answered" ? "live" : view.thread.status === "closed" ? "draft" : "soon"}>{CREATOR_STATUS_LABELS[view.thread.status]}</Badge>
                  </div>
                  <ol className="flex flex-col gap-3" aria-label="Messages" aria-live="polite">
                    {view.thread.messages.map((message) => (
                      <li key={message.id} className={cn("flex max-w-[85%] flex-col gap-1", message.from === "creator" ? "self-end items-end" : "self-start items-start")}>
                        <span className="text-xs text-mute">
                          {message.from === "creator" ? "You" : "Pickstall team"} · {timeAgo(new Date(message.createdAt).toISOString(), now)}
                        </span>
                        <div className={cn("flex flex-col gap-2 rounded-lg px-3 py-2 text-sm", message.from === "creator" ? "bg-blue text-on-blue" : "bg-bg-subtle text-ink")}>{paragraphs(message.body)}</div>
                      </li>
                    ))}
                  </ol>
                  <div ref={endRef} />
                  {view.thread.status === "open" && view.thread.lastFrom === "creator" && <p className="text-xs text-mute">Sent. The team will reply here and by email.</p>}
                  <form
                    className="flex flex-col gap-2 border-t border-line pt-4"
                    onSubmit={(event) => {
                      event.preventDefault();
                      reply(view.id);
                    }}
                  >
                    <label htmlFor="help-reply" className="text-sm font-semibold">
                      {view.thread.status === "closed" ? "Write again to reopen this chat" : "Your message"}
                    </label>
                    <Textarea id="help-reply" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={SUPPORT_BODY_MAX} rows={3} aria-describedby={error ? "help-reply-error" : undefined} />
                    {error && (
                      <p id="help-reply-error" role="alert" className="text-sm text-danger">
                        {error}
                      </p>
                    )}
                    <Button type="submit" disabled={pending} className="self-end">
                      <Send aria-hidden="true" className="size-4" />
                      Send
                    </Button>
                  </form>
                </div>
              ))}
          </SheetBody>
        </SheetContent>
      </Sheet>
    </>
  );
}
