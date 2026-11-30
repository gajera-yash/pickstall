import "server-only";

import { deletedAccountKey } from "@/lib/account/deleted-key";
import { canonicalEmail } from "@/lib/auth/email-rules";
import { collections } from "@/lib/db/collections";

/**
 * True when this inbox had an account that was deleted: no second free trial (D-074) or founding spot
 * (D-143). Pass only the signed-in user's own verified email, so nobody can look up someone else's.
 */
export async function isReturningAccount(email: string): Promise<boolean> {
  const key = canonicalEmail(email);
  if (!key) return false;
  const { deletedAccounts } = await collections();
  return (await deletedAccounts.findOne({ _id: deletedAccountKey(key) }, { projection: { _id: 1 } })) !== null;
}
