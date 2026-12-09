import "server-only";

import { inngest } from "@/lib/inngest/client";
import { writeDueNudges } from "@/lib/marketing/activation/coach";

/**
 * Every day at 10:00 India time, writes a draft for every store whose setup nudge is due (D-157), and
 * sends them only when the founder turned auto-send on. A rerun makes no second nudge (unique index).
 */
export const dailyActivationFunction = inngest.createFunction(
  { id: "growth-activation-coach", triggers: [{ cron: "TZ=Asia/Kolkata 0 10 * * *" }] },
  async ({ step }) => {
    const result = await step.run("write-due-nudges", () => writeDueNudges(new Date()));
    return result;
  },
);
