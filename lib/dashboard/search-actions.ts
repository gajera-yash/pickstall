"use server";

import { z } from "zod";

import { requireCreator } from "@/lib/auth/guards";
import { DASHBOARD_PATH } from "@/lib/auth/post-login";
import { searchStore, type StoreSearchResults } from "@/lib/dashboard/search";
import { logger } from "@/lib/logger";
import { rateLimitKey, takeRateLimit } from "@/lib/rate-limit";
import { err, ok, type Result } from "@/lib/result";

const query = z.string().trim().min(2).max(80);

/** Searches the session owner's own products, orders and customers (Ctrl+K). The text is never logged. */
export async function searchStoreAction(raw: unknown): Promise<Result<StoreSearchResults>> {
  const { user, store } = await requireCreator(DASHBOARD_PATH);
  const parsed = query.safeParse(raw);
  if (!parsed.success) return ok({ products: [], orders: [], customers: [] });
  if (!(await takeRateLimit(rateLimitKey("dashboard-search:owner", user.id), 120, 5))) return err("Slow down a little, then try again.");
  try {
    return ok(await searchStore(store.id, parsed.data));
  } catch (error) {
    logger.error("dashboard.search_failed", { name: error instanceof Error ? error.name : undefined });
    return err("Couldn't search. Try again.");
  }
}
