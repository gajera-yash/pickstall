import { NextResponse, type NextRequest } from "next/server";

import { appOriginFrom } from "@/lib/app-origin";
import { logger } from "@/lib/logger";
import { inviteLandingPath } from "@/lib/marketing/acquisition";
import { inviteSlugOf, inviterExists } from "@/lib/referrals/queries";

// A creator's invite link (D-158): /invite/<username> goes to our home page tagged with the invite, so
// a signup from it counts for that creator. A username that is not a store goes home untagged. No
// cookie and nothing stored here: the home page notes the tags for this tab only (D-119).
export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug: raw } = await params;
  const origin = appOriginFrom(request.headers);
  const slug = inviteSlugOf(raw);
  let target = "/";
  if (slug) {
    try {
      if (await inviterExists(slug)) target = inviteLandingPath(slug);
    } catch (error) {
      logger.error("referrals.invite_lookup_failed", { name: error instanceof Error ? error.name : undefined });
    }
  }
  return NextResponse.redirect(new URL(target, origin), { status: 307, headers: { "Cache-Control": "no-store" } });
}
