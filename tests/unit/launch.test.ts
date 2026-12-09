import { describe, expect, it } from "vitest";

// D-159: the launch phase in India dates, the countdown words and the signup note.

import { LAUNCH_DATE } from "@/lib/config";
import { countdownText, launchDateLabel, launchPhase, signupLaunchNote } from "@/lib/landing/launch";

// Midnight India time on 1 Jan 2027 is 18:30 UTC on 31 Dec 2026.
const IST_MIDNIGHT_LAUNCH = Date.parse("2026-12-31T18:30:00.000Z");

describe("launch phase", () => {
  it("launches on 1 January 2027", () => {
    expect(LAUNCH_DATE).toBe("2027-01-01");
    expect(launchDateLabel("long")).toBe("1 January 2027");
    expect(launchDateLabel("short")).toBe("1 Jan 2027");
  });

  it("counts whole India days before launch", () => {
    expect(launchPhase(new Date("2026-12-09T06:00:00.000Z"))).toEqual({ phase: "before", daysLeft: 23 });
    expect(launchPhase(new Date(IST_MIDNIGHT_LAUNCH - 60_000))).toEqual({ phase: "before", daysLeft: 1 });
  });

  it("switches at midnight India time, not UTC", () => {
    expect(launchPhase(new Date(IST_MIDNIGHT_LAUNCH))).toEqual({ phase: "today" });
    expect(launchPhase(new Date("2027-01-01T18:29:00.000Z"))).toEqual({ phase: "today" });
    expect(launchPhase(new Date("2027-01-01T18:30:00.000Z"))).toEqual({ phase: "after" });
  });

  it("words the countdown and the signup note", () => {
    expect(countdownText(23)).toBe("23 days to go");
    expect(countdownText(1)).toBe("Launching tomorrow");
    expect(signupLaunchNote(new Date("2026-12-09T06:00:00.000Z"))).toMatch(/launches on 1 January 2027/);
    expect(signupLaunchNote(new Date(IST_MIDNIGHT_LAUNCH))).toMatch(/live today/);
    expect(signupLaunchNote(new Date("2027-01-05T06:00:00.000Z"))).toBeNull();
  });
});
