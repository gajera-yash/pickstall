import { describe, expect, it, vi } from "vitest";

// D-158: the invite link and where it lands, how a signup from it is saved, and which usernames an
// invite link accepts.

vi.mock("server-only", () => ({}));

import { acquisitionFrom, INVITE_SOURCE, inviteLandingPath, invitePath } from "@/lib/marketing/acquisition";
import { inviteSlugOf } from "@/lib/referrals/queries";

describe("creator invite links", () => {
  it("shares a short path and lands on the home page tagged with the inviter", () => {
    expect(invitePath("priya")).toBe("/invite/priya");
    const landing = new URL(inviteLandingPath("priya"), "https://pickstall.store");
    expect(landing.pathname).toBe("/");
    expect(Object.fromEntries(landing.searchParams)).toEqual({ utm_source: INVITE_SOURCE, utm_medium: "invite", utm_campaign: "priya" });
  });

  it("saves a signup from the landing as a creator invite for that username", () => {
    expect(acquisitionFrom({ source: INVITE_SOURCE, medium: "invite", campaign: "priya", referrer: "" }, "pickstall.store")).toEqual({
      ref: null,
      source: INVITE_SOURCE,
      medium: "invite",
      campaign: "priya",
      referrer: null,
    });
  });

  it("accepts only usernames", () => {
    expect(inviteSlugOf(" Priya ")).toBe("priya");
    expect(inviteSlugOf("fit_with-raj")).toBe("fit_with-raj");
    expect(inviteSlugOf("a")).toBeNull();
    expect(inviteSlugOf("../admin")).toBeNull();
    expect(inviteSlugOf("x".repeat(41))).toBeNull();
    expect(inviteSlugOf(undefined)).toBeNull();
  });
});
