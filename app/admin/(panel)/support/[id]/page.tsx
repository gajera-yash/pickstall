import { ArrowLeft, Sparkles } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { AdminPageTitle, PlanBadge } from "@/components/admin/admin-ui";
import { SupportLive } from "@/components/admin/support-live";
import { SupportReply } from "@/components/admin/support-reply";
import { formatDay } from "@/components/dashboard/orders-ui";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { creatorActivity } from "@/lib/admin/creator-activity";
import { requireAdmin } from "@/lib/admin/guard";
import { adminStoreDetail } from "@/lib/admin/queries";
import { SETUP_STEPS, SETUP_STEP_STUCK, agoText } from "@/lib/admin/setup-funnel-rules";
import { TEAM_STATUS_LABELS, threadStamp } from "@/lib/support/rules";
import { adminThread, markTeamRead } from "@/lib/support/store";
import { cn } from "@/lib/utils";
import { isUuid } from "@/lib/media/media";

// One help chat (D-163): the messages, who the creator is and where they are in setup, and the reply box.
export default function AdminSupportThreadPage({ params }: PageProps<"/admin/support/[id]">) {
  return (
    <>
      <Link href="/admin/support" className="inline-flex items-center gap-1 self-start text-sm font-semibold text-mute hover:text-ink">
        <ArrowLeft aria-hidden="true" className="size-4" />
        Support
      </Link>
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-lg" />}>
        <ThreadContent params={params} />
      </Suspense>
    </>
  );
}

function timeOf(at: Date): string {
  return at.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
}

async function ThreadContent({ params }: Pick<PageProps<"/admin/support/[id]">, "params">) {
  const [, { id }] = await Promise.all([requireAdmin("support"), params]);
  if (!isUuid(id)) notFound();
  const thread = await adminThread(id);
  if (!thread) notFound();
  if (thread.teamUnread > 0) await markTeamRead(id);
  const [store, activity] = await Promise.all([adminStoreDetail(thread.storeId).catch(() => null), creatorActivity(thread.storeId).catch(() => null)]);
  const now = new Date();

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <SupportLive threadId={thread.id} stamp={threadStamp(thread)} />
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <AdminPageTitle title={thread.subject} />
          <Badge variant={thread.status === "open" ? "soon" : thread.status === "answered" ? "live" : "draft"}>{TEAM_STATUS_LABELS[thread.status]}</Badge>
        </div>
        <Card className="gap-4">
          <ol className="flex flex-col gap-4" aria-label="Messages" aria-live="polite">
            {thread.messages.map((message) => (
              <li key={message.id} className={cn("flex max-w-[85%] flex-col gap-1", message.from === "team" ? "self-end items-end" : "self-start items-start")}>
                <span className="text-xs text-mute">
                  {message.from === "team" ? "Pickstall team" : (store?.name ?? "Creator")} · {timeOf(message.createdAt)}
                </span>
                <div className={cn("rounded-lg px-3 py-2 text-sm whitespace-pre-wrap", message.from === "team" ? "bg-blue text-on-blue" : "bg-bg-subtle text-ink")}>{message.body}</div>
              </li>
            ))}
          </ol>
          {thread.aiAnswer && (
            <details className="rounded-md border border-line text-sm">
              <summary className="flex min-h-11 cursor-pointer items-center gap-1.5 px-3 font-semibold text-blue">
                <Sparkles aria-hidden="true" className="size-4" />
                The AI answer the creator saw before writing to us
              </summary>
              <p className="border-t border-line px-3 py-3 whitespace-pre-wrap text-mute">{thread.aiAnswer}</p>
            </details>
          )}
        </Card>
        <Card>
          <SupportReply threadId={thread.id} status={thread.status} />
        </Card>
      </div>

      <aside aria-label="Creator" className="flex flex-col gap-4">
        <Card className="gap-3">
          <h2 className="font-display text-h4">Creator</h2>
          {store ? (
            <>
              <div className="flex flex-col">
                <Link href={`/admin/creators/${store.id}`} className="font-semibold hover:underline">
                  {store.name}
                </Link>
                <span className="text-sm text-mute">@{store.slug}</span>
                <span className="text-sm break-all text-mute">{store.ownerEmail || "no email"}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <PlanBadge access={store.access} />
                {store.isPublished ? <Badge variant="live">Live</Badge> : <Badge variant="draft">Draft</Badge>}
              </div>
              <dl className="grid gap-2 text-sm">
                <div>
                  <dt className="text-mute">Joined</dt>
                  <dd>{formatDay(store.createdAt)}</dd>
                </div>
                {activity && (
                  <>
                    <div>
                      <dt className="text-mute">Setup</dt>
                      <dd>
                        {activity.stage.doneCount} of {SETUP_STEPS.length} steps · {activity.stage.stuckAt ? SETUP_STEP_STUCK[activity.stage.stuckAt] : "every step done"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-mute">Last active</dt>
                      <dd>{agoText(activity.lastActive, now)}</dd>
                    </div>
                  </>
                )}
                {thread.pagePath && (
                  <div>
                    <dt className="text-mute">Asked from</dt>
                    <dd className="font-mono text-xs break-all">{thread.pagePath}</dd>
                  </div>
                )}
              </dl>
            </>
          ) : (
            <p className="text-sm text-mute">This store was deleted.</p>
          )}
        </Card>
      </aside>
    </div>
  );
}
