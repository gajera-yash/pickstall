"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireAdmin } from "@/lib/admin/guard";
import { recordAudit } from "@/lib/audit/log";
import { FINANCE_WRITE_RATE_LIMIT } from "@/lib/config";
import { entryNotFound, financeEntryId, parseFinanceEntry } from "@/lib/finance/entry";
import { insertFinanceEntry, setFinanceEntryDeleted, updateFinanceEntry } from "@/lib/finance/mutations";
import { indiaToday } from "@/lib/finance/periods";
import { logger } from "@/lib/logger";
import { rateLimitKey, takeRateLimit } from "@/lib/rate-limit";
import { getClientIpHash } from "@/lib/request-ip";
import { err, ok, type Result } from "@/lib/result";

// Admin money tracker actions (D-154). Each one: requireAdmin("finance"), a rate limit, Zod-checked input,
// the change, then an audit record (entry id, kind and amount; never the descriptions).

const PAGE = "/admin/finance";
const FAILED = "Couldn't save. Try again.";

async function allowed(adminId: string): Promise<boolean> {
  return takeRateLimit(rateLimitKey("admin-finance", adminId), FINANCE_WRITE_RATE_LIMIT.max, FINANCE_WRITE_RATE_LIMIT.windowMinutes);
}

const saveInput = z.object({ id: z.uuid().optional(), entry: z.unknown() });

/** Adds an entry, or changes one when `id` is given. */
export async function saveFinanceEntryAction(raw: unknown): Promise<Result<{ id: string }>> {
  const admin = await requireAdmin("finance");
  const input = saveInput.safeParse(raw);
  if (!input.success) return err("Check the form and try again.");
  if (!(await allowed(admin.id))) return err("Slow down a little, then try again.");
  const values = parseFinanceEntry(input.data.entry, indiaToday());
  if (!values.ok) return values;

  try {
    const ipHash = await getClientIpHash().catch(() => null);
    const meta = { kind: values.data.kind, amountCents: values.data.amountCents };
    let id: string;
    if (input.data.id) {
      if (!(await updateFinanceEntry(input.data.id, values.data, admin.id))) return entryNotFound();
      id = input.data.id;
      await recordAudit({ actorId: admin.id, action: "admin.finance_entry_updated", meta: { entryId: id, ...meta }, ipHash });
    } else {
      id = await insertFinanceEntry(values.data, admin.id);
      await recordAudit({ actorId: admin.id, action: "admin.finance_entry_added", meta: { entryId: id, ...meta }, ipHash });
    }
    revalidatePath(PAGE);
    return ok({ id });
  } catch (error) {
    logger.error("finance.save_failed", { name: error instanceof Error ? error.name : undefined });
    return err(FAILED);
  }
}

async function setDeleted(raw: unknown, deleted: boolean): Promise<Result<null>> {
  const admin = await requireAdmin("finance");
  const input = financeEntryId.safeParse(raw);
  if (!input.success) return entryNotFound();
  if (!(await allowed(admin.id))) return err("Slow down a little, then try again.");
  try {
    const changed = await setFinanceEntryDeleted(input.data.id, deleted, admin.id);
    if (!changed) return entryNotFound();
    await recordAudit({
      actorId: admin.id,
      action: deleted ? "admin.finance_entry_deleted" : "admin.finance_entry_restored",
      meta: { entryId: input.data.id, kind: changed.kind, amountCents: changed.amountCents },
      ipHash: await getClientIpHash().catch(() => null),
    });
    revalidatePath(PAGE);
    return ok(null);
  } catch (error) {
    logger.error("finance.delete_failed", { name: error instanceof Error ? error.name : undefined });
    return err(FAILED);
  }
}

/** Deletes an entry (kept, marked deleted, so it can be restored). */
export async function deleteFinanceEntryAction(raw: unknown): Promise<Result<null>> {
  return setDeleted(raw, true);
}

/** Brings a deleted entry back. */
export async function restoreFinanceEntryAction(raw: unknown): Promise<Result<null>> {
  return setDeleted(raw, false);
}
