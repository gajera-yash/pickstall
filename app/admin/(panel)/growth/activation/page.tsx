import { ArrowLeft, Rocket } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

import { AdminPageTitle } from "@/components/admin/admin-ui";
import { AutoSendSwitch, NudgeDraft, StopStoreButton, WriteDueButton } from "@/components/admin/growth/activation-ui";
import { formatDay } from "@/components/dashboard/orders-ui";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAdmin } from "@/lib/admin/guard";
import { coachRows, getCoachAutoSend, type CoachRow } from "@/lib/marketing/activation/coach";
import { NUDGE_STEP_LABELS } from "@/lib/marketing/activation/rules";
import { writerStatus } from "@/lib/marketing/drafts";

// Activation (D-157): creators who signed up in the last 14 days and have not published, where each is
// stuck, and the setup nudges for them. Drafts wait for the founder unless auto-send is on.
export default function GrowthActivationPage() {
  return (
    <>
      <Link href="/admin/growth" className="inline-flex min-h-10 items-center gap-1 self-start text-sm font-semibold text-mute hover:text-ink">
        <ArrowLeft aria-hidden="true" className="size-4" />
        All leads
      </Link>
      <AdminPageTitle title="Activation" description="Creators who signed up but have not published yet. A friendly email at the step they are stuck on: read it, then send." />
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-lg" />}>
        <ActivationBody />
      </Suspense>
    </>
  );
}

function StoreCard({ row }: { row: CoachRow }) {
  const draft = row.nudges.find((nudge) => nudge.status === "draft");
  const done = row.nudges.filter((nudge) => nudge.status !== "draft");
  return (
    <li className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col">
          <Link href={`/admin/creators/${row.storeId}`} className="truncate font-semibold hover:underline">
            {row.storeName}
          </Link>
          <span className="text-xs text-mute">
            Signed up {formatDay(row.createdAt)} · {row.productCount} {row.productCount === 1 ? "product" : "products"}
          </span>
        </div>
        <Badge variant={row.step === "not_published" ? "live" : "draft"}>{NUDGE_STEP_LABELS[row.step]}</Badge>
      </div>
      {row.optedOut && <p className="text-xs text-mute">No nudges for this store (stopped by the creator or by you).</p>}
      {done.length > 0 && (
        <ul className="flex flex-col gap-1 text-xs text-mute">
          {done.map((nudge) => (
            <li key={nudge._id}>
              {nudge.number === 1 ? "First" : "Second"} nudge {nudge.status === "sent" ? `sent ${formatDay(nudge.sentAt ?? null)}` : "skipped"}: {nudge.subject}
            </li>
          ))}
        </ul>
      )}
      {draft ? (
        <NudgeDraft draft={{ id: draft._id, number: draft.number, subject: draft.subject, body: draft.body, writer: draft.writer, model: draft.model, note: draft.note }} />
      ) : !row.optedOut && row.due ? (
        <p className="text-xs text-mute">A nudge is due: press &quot;Write due drafts now&quot; above, or wait for 10:00 India time.</p>
      ) : !row.optedOut ? (
        <p className="text-xs text-mute">{row.nudges.length === 0 ? "Too early: the first nudge comes 48 hours after signup." : "Nothing due now."}</p>
      ) : null}
      {!row.optedOut && <StopStoreButton storeId={row.storeId} storeName={row.storeName} />}
    </li>
  );
}

async function ActivationBody() {
  await requireAdmin("growth");
  const [rows, autoSend] = await Promise.all([coachRows(), getCoachAutoSend()]);
  const writer = writerStatus();
  const withDraft = rows.filter((row) => row.nudges.some((nudge) => nudge.status === "draft"));
  const rest = rows.filter((row) => !withDraft.includes(row));

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="coach-settings" className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-4 sm:p-6">
        <h2 id="coach-settings" className="font-display text-h4">
          How nudges go out
        </h2>
        <p className="text-sm text-mute">
          First nudge 48 hours after signup, a second one 5 days later if they are still stuck, never more. Written by {writer.name === "template" ? "the template (no AI)" : `Groq (${writer.model})`}, from &quot;Yash from Pickstall&quot;, replies to your support inbox.
        </p>
        <AutoSendSwitch initial={autoSend} />
        <WriteDueButton />
      </section>

      {rows.length === 0 ? (
        <EmptyState icon={Rocket} title="Nobody is stuck">
          Every creator who signed up in the last 14 days has published, or there are no new signups yet.
        </EmptyState>
      ) : (
        <>
          {withDraft.length > 0 && (
            <section aria-labelledby="drafts-title" className="flex flex-col gap-3">
              <h2 id="drafts-title" className="font-display text-h4">
                Drafts to send ({withDraft.length})
              </h2>
              <ul className="grid gap-3 lg:grid-cols-2">
                {withDraft.map((row) => (
                  <StoreCard key={`${row.storeId}-${row.nudges.map((nudge) => nudge.updatedAt.getTime()).join("-")}`} row={row} />
                ))}
              </ul>
            </section>
          )}
          {rest.length > 0 && (
            <section aria-labelledby="others-title" className="flex flex-col gap-3">
              <h2 id="others-title" className="font-display text-h4">
                Not published yet ({rest.length})
              </h2>
              <ul className="grid gap-3 lg:grid-cols-2">
                {rest.map((row) => (
                  <StoreCard key={row.storeId} row={row} />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
