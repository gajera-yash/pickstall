import { Check, Circle } from "lucide-react";

import { formatDay, ListCard } from "@/components/dashboard/orders-ui";
import { Badge } from "@/components/ui/badge";
import type { CreatorActivity } from "@/lib/admin/creator-activity";
import { SETUP_STEPS, SETUP_STEP_LABELS, SETUP_STEP_STUCK, agoText } from "@/lib/admin/setup-funnel-rules";

const KIND_VARIANT = { account: "draft", store: "testMode", product: "live", payments: "soon", sale: "live", plan: "soon" } as const;
const KIND_LABEL = { account: "Account", store: "Store", product: "Product", payments: "Payments", sale: "Sale", plan: "Plan" } as const;

function timeOf(at: Date): string {
  return at.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
}

/** Setup progress, last active and the creator's own activity (D-162), on the admin creator page. */
export function CreatorActivityPanel({ activity }: { activity: CreatorActivity }) {
  const now = new Date();
  const { stage, progress } = activity;
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
      <section aria-labelledby="admin-setup" className="flex flex-col gap-3">
        <h2 id="admin-setup" className="font-display text-h3">
          Setup
        </h2>
        <ListCard>
          <div className="flex flex-col gap-1 border-b border-line p-4">
            <p className="font-semibold">{stage.stuckAt ? `Stuck: ${SETUP_STEP_STUCK[stage.stuckAt].toLowerCase()}` : "Every step done"}</p>
            <p className="text-sm text-mute">
              {stage.doneCount} of {SETUP_STEPS.length} steps done{stage.stuckAt ? ` · waiting ${stage.days === 1 ? "1 day" : `${stage.days} days`}` : ""}
            </p>
          </div>
          <ol className="flex flex-col">
            {SETUP_STEPS.map((step) => {
              const item = progress[step];
              return (
                <li key={step} className="flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-b-0">
                  {item.done ? <Check aria-hidden="true" className="size-4 shrink-0 text-mint" /> : <Circle aria-hidden="true" className="size-4 shrink-0 text-mute" />}
                  <span className={`flex-1 text-sm ${item.done ? "font-semibold" : "text-mute"}`}>
                    {SETUP_STEP_LABELS[step]}
                    <span className="sr-only">{item.done ? ", done" : ", not done"}</span>
                  </span>
                  <span className="text-xs text-mute">{item.done ? (item.at ? formatDay(item.at) : "done") : ""}</span>
                </li>
              );
            })}
          </ol>
          <dl className="grid grid-cols-2 gap-3 border-t border-line p-4 text-sm">
            <div>
              <dt className="text-mute">Dashboard last opened</dt>
              <dd className="font-semibold">{agoText(activity.lastDashboard, now)}</dd>
            </div>
            <div>
              <dt className="text-mute">Last sign-in</dt>
              <dd className="font-semibold">{agoText(activity.lastSignIn, now)}</dd>
            </div>
          </dl>
        </ListCard>
      </section>

      <section aria-labelledby="admin-activity" className="flex flex-col gap-3">
        <h2 id="admin-activity" className="font-display text-h3">
          Activity
        </h2>
        <ListCard>
          {activity.events.length === 0 ? (
            <p className="p-4 text-sm text-mute">Nothing yet.</p>
          ) : (
            <ol className="flex max-h-[28rem] flex-col overflow-y-auto">
              {activity.events.map((event, index) => (
                <li key={`${event.at.getTime()}-${index}`} className="flex items-start gap-3 border-b border-line px-4 py-2.5 last:border-b-0">
                  <Badge variant={KIND_VARIANT[event.kind]} className="mt-0.5 shrink-0">
                    {KIND_LABEL[event.kind]}
                  </Badge>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="text-sm font-semibold">{event.label}</span>
                    {event.detail && <span className="truncate text-xs text-mute">{event.detail}</span>}
                  </div>
                  <time dateTime={event.at.toISOString()} className="shrink-0 text-xs whitespace-nowrap text-mute">
                    {timeOf(event.at)}
                  </time>
                </li>
              ))}
            </ol>
          )}
          <p className="border-t border-line px-4 py-2 text-xs text-mute">Product, details and dashboard activity is kept from 11 December 2026; sign-ins, payments, publishing and plans from earlier.</p>
        </ListCard>
      </section>
    </div>
  );
}
