import { NextResponse, type NextRequest } from "next/server";

import { ordersCsv } from "@/lib/admin/csv";
import { currentAdminFor } from "@/lib/admin/guard";
import { adminOrdersForExport } from "@/lib/admin/queries";
import { parseOrderFilters } from "@/lib/admin/sales-rules";
import { logger } from "@/lib/logger";
import { csvResponseHeaders } from "@/lib/orders/export";
import { rateLimitKey, takeRateLimit } from "@/lib/rate-limit";

const NO_STORE = { "Cache-Control": "no-store" };

// Admin CSV of orders with the list's filters (D-153). Admins only (anyone else gets a 404); at most
// 5,000 rows; formulas are neutralized.
export async function GET(request: NextRequest) {
  const admin = await currentAdminFor("orders");
  if (!admin) return new NextResponse("Not found", { status: 404, headers: NO_STORE });
  if (!(await takeRateLimit(rateLimitKey("admin-export", admin.id), 20, 10))) return new NextResponse("Too many exports. Try again in a few minutes.", { status: 429, headers: NO_STORE });
  try {
    const filters = parseOrderFilters(Object.fromEntries(request.nextUrl.searchParams));
    return new NextResponse(ordersCsv(await adminOrdersForExport({ ...filters, before: undefined })), { headers: csvResponseHeaders("pickstall-orders.csv") });
  } catch (error) {
    logger.error("admin.export_failed", { name: error instanceof Error ? error.name : undefined });
    return new NextResponse("Couldn't export. Try again.", { status: 500, headers: NO_STORE });
  }
}
