import { describe, expect, it } from "vitest";

// QA sheet fixes (2026-12-07, rows 71-79): customers counted once per range, every coupon error at
// once, old saved social links flagged, and today's time zone names in the coaching editor.

import { canonicalTimeZone, canonicalTimeZones } from "@/lib/coaching/zone-names";
import { isValidTimeZone } from "@/lib/coaching/settings";
import { couponInputFor } from "@/lib/coupons/rules";
import { customersPerRange } from "@/lib/orders/series";
import { errorFor, fieldErrors, firstIssuePerField } from "@/lib/result";
import { savedLinkProblem } from "@/lib/stores/social-handles";

describe("customers per range (#71)", () => {
  const now = new Date("2026-12-07T10:00:00Z");

  it("counts one buyer once, even when they paid on several days", () => {
    const rows = [
      { _id: "2026-12-07", buyers: ["a@example.com", "b@example.com"] },
      { _id: "2026-12-05", buyers: ["a@example.com"] },
      { _id: "2026-11-20", buyers: ["a@example.com", "c@example.com"] },
      { _id: "2026-09-20", buyers: ["d@example.com"] },
      { _id: "2026-08-20", buyers: ["e@example.com"] }, // older than 90 days: never counted
    ];
    expect(customersPerRange(rows, 90, now)).toEqual({ 7: 2, 30: 3, 90: 4 });
  });

  it("leaves out ranges longer than the data", () => {
    expect(customersPerRange([], 30, now)).toEqual({ 7: 0, 30: 0 });
  });
});

describe("coupon form (#74)", () => {
  const parse = (input: Record<string, unknown>) =>
    couponInputFor("usd", () => new Date("2026-12-07T12:00:00Z")).safeParse({ code: "", kind: "percent", percentOff: "", amountOff: "", productIds: null, maxRedemptions: "", oncePerEmail: false, expiresAt: "", ...input });

  it("reports the code and the discount together on an empty form", () => {
    const parsed = parse({});
    const result = fieldErrors(firstIssuePerField(parsed.error?.issues ?? []));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(errorFor(result, "code")).toMatch(/3 to 20 letters/);
    expect(errorFor(result, "percentOff")).toBe("Enter a percentage from 1 to 100.");
  });

  it("reports an amount and an end date together with a bad code", () => {
    const parsed = parse({ code: "A B", kind: "amount", amountOff: "0", expiresAt: "2020-01-01T00:00:00Z" });
    const fields = firstIssuePerField(parsed.error?.issues ?? []);
    expect(Object.keys(fields).sort()).toEqual(["amountOff", "code", "expiresAt"]);
  });

  it("still accepts a good coupon", () => {
    expect(parse({ code: "save10", percentOff: "10" }).data).toMatchObject({ code: "SAVE10", percentOff: 10 });
  });
});

describe("saved social links (#78)", () => {
  it("flags a saved YouTube link made from the website address", () => {
    expect(savedLinkProblem("youtube", "https://www.youtube.com/@youtube.com")).toBe("Type your username, not the website address.");
  });

  it("passes good links", () => {
    expect(savedLinkProblem("youtube", "https://www.youtube.com/@mayafit")).toBeNull();
    expect(savedLinkProblem("email", "mailto:maya@example.com")).toBeNull();
    expect(savedLinkProblem("website", "https://maya.example.com")).toBeNull();
  });
});

describe("time zone names (#79)", () => {
  it("uses today's names for old ones and keeps the rest", () => {
    expect(canonicalTimeZone("Asia/Calcutta")).toBe("Asia/Kolkata");
    expect(canonicalTimeZone("Africa/Asmera")).toBe("Africa/Asmara");
    expect(canonicalTimeZone("Europe/London")).toBe("Europe/London");
    expect(canonicalTimeZones(["UTC", "Asia/Calcutta", "Asia/Kolkata"])).toEqual(["UTC", "Asia/Kolkata"]);
  });

  it("every new name is a real time zone the server accepts", () => {
    for (const zone of ["Asia/Kolkata", "Africa/Asmara", "Asia/Kathmandu", "Asia/Yangon", "Asia/Ho_Chi_Minh", "Europe/Kyiv", "America/Nuuk", "Pacific/Kanton"]) {
      expect(isValidTimeZone(zone)).toBe(true);
    }
  });
});
