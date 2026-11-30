import { NextResponse, type NextRequest } from "next/server";

import { appOriginFrom } from "@/lib/app-origin";
import { getCurrentUser } from "@/lib/auth/guards";
import { logger } from "@/lib/logger";
import { getClientIpHash } from "@/lib/request-ip";
import { recordStoreStat } from "@/lib/store-stats/record";
import { STORE_STATS_MAX_BYTES, storeStatInput } from "@/lib/store-stats/rules";

// Counts a store view, product view or Buy click (D-144), sent in the background by the store pages.
// Every valid message gets the same empty 204, counted or not, so it says nothing about a store.

const answer = (status: number) => new NextResponse(null, { status, headers: { "Cache-Control": "no-store" } });

/** Only our own pages. Browsers always send Origin with these; "null" needs Sec-Fetch-Site, which a page cannot set. */
function fromOurPages(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  if (origin === "null") return site === "same-origin";
  return origin === new URL(appOriginFrom(request.headers)).origin && (site === null || site === "same-origin");
}

export async function POST(request: NextRequest) {
  if (!fromOurPages(request)) return answer(403);
  if (Number(request.headers.get("content-length") ?? 0) > STORE_STATS_MAX_BYTES) return answer(413);

  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > STORE_STATS_MAX_BYTES) return answer(413);
    body = JSON.parse(text);
  } catch {
    return answer(400);
  }
  const parsed = storeStatInput.safeParse(body);
  if (!parsed.success) return answer(400);
  // Global Privacy Control: the browser checks it too, but the header is the visitor's own request.
  if (request.headers.get("sec-gpc") === "1") return answer(204);

  try {
    await recordStoreStat(parsed.data, {
      ipHash: await getClientIpHash(),
      userAgent: request.headers.get("user-agent"),
      userId: async () => (await getCurrentUser())?.id ?? null,
    });
  } catch (error) {
    // A lost count must never matter to the visitor.
    logger.warn("store_stats.record_failed", { name: error instanceof Error ? error.name : undefined });
  }
  return answer(204);
}
