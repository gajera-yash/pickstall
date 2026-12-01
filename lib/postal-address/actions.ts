"use server";

import { revalidatePath } from "next/cache";

import { requireCreator } from "@/lib/auth/guards";
import { logger } from "@/lib/logger";
import { savePostalAddress } from "@/lib/postal-address/queries";
import { postalAddressInput, type PostalAddress } from "@/lib/postal-address/rules";
import { rateLimitKey, takeRateLimit } from "@/lib/rate-limit";
import { err, fieldErrors, firstIssuePerField, ok, type Result } from "@/lib/result";

const PATH = "/dashboard/marketing";

/** Saves the postal address of the session owner's store (D-139). The address is never logged. */
export async function savePostalAddressAction(raw: unknown): Promise<Result<{ address: PostalAddress }>> {
  const { user, store } = await requireCreator(`${PATH}/emails`);
  const parsed = postalAddressInput.safeParse(raw);
  // Every problem at once (one per field), so the creator can fix them in one go.
  if (!parsed.success) return fieldErrors(firstIssuePerField(parsed.error.issues), "Check the address and try again.");
  if (!(await takeRateLimit(rateLimitKey("postal-address:owner", user.id), 30, 10))) return err("Slow down a little, then try again.");
  try {
    if (!(await savePostalAddress(store.id, parsed.data))) return err("We couldn't find your store.");
  } catch (error) {
    logger.error("postal_address.save_failed", { name: error instanceof Error ? error.name : undefined });
    return err("Couldn't save. Try again.");
  }
  revalidatePath(PATH, "layout");
  return ok({ address: parsed.data });
}
