import { NextResponse, type NextRequest } from "next/server";

import { currentAdminFor } from "@/lib/admin/guard";
import { recordAudit } from "@/lib/audit/log";
import { financeCsv } from "@/lib/finance/csv";
import { FINANCE_KINDS, isFinanceCategory, isFinanceParty } from "@/lib/finance/options";
import { indiaToday, inPeriod, resolvePeriod } from "@/lib/finance/periods";
import { liveFinanceEntries } from "@/lib/finance/queries";
import { filterEntries } from "@/lib/finance/summary";
import { logger } from "@/lib/logger";
import { csvResponseHeaders } from "@/lib/orders/export";
import { rateLimitKey, takeRateLimit } from "@/lib/rate-limit";
import { getClientIpHash } from "@/lib/request-ip";

const NO_STORE = { "Cache-Control": "no-store" };

// The business books as CSV (D-154), with the page's period and filters, oldest first so it reads
// like a ledger. Admins only (anyone else gets a 404); spreadsheet formulas are neutralized.
export async function GET(request: NextRequest) {
  const admin = await currentAdminFor("finance");
  if (!admin) return new NextResponse("Not found", { status: 404, headers: NO_STORE });
  if (!(await takeRateLimit(rateLimitKey("admin-export", admin.id), 20, 10))) return new NextResponse("Too many exports. Try again in a few minutes.", { status: 429, headers: NO_STORE });

  const params = request.nextUrl.searchParams;
  const text = (key: string, max: number) => params.get(key)?.trim().slice(0, max) || undefined;
  const period = resolvePeriod(text("period", 20), indiaToday());
  const kind = text("kind", 20);
  const party = text("party", 40);
  const category = text("category", 40);
  try {
    const entries = filterEntries(
      (await liveFinanceEntries()).filter((entry) => inPeriod(entry.day, period)),
      {
        kind: kind && (FINANCE_KINDS as readonly string[]).includes(kind) ? kind : undefined,
        party: party && isFinanceParty(party) ? party : undefined,
        category: category && isFinanceCategory(category) ? category : undefined,
        q: text("q", 80),
      },
    ).reverse();
    await recordAudit({ actorId: admin.id, action: "admin.finance_exported", meta: { rows: entries.length, period: period.key }, ipHash: await getClientIpHash().catch(() => null) });
    const name = `pickstall-finance-${period.key === "month" ? indiaToday().slice(0, 7) : period.key}.csv`;
    return new NextResponse(financeCsv(entries), { headers: csvResponseHeaders(name) });
  } catch (error) {
    logger.error("admin.export_failed", { name: error instanceof Error ? error.name : undefined });
    return new NextResponse("Couldn't export. Try again.", { status: 500, headers: NO_STORE });
  }
}
