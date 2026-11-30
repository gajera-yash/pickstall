import { beforeEach, describe, expect, it, vi } from "vitest";

// Postal address (D-139): the form's rules, and every action that sends or turns on a marketing
// email refuses on the server without an address. Saving uses only the session's own store.

const m = vi.hoisted(() => ({
  requireCreator: vi.fn(),
  takeRateLimit: vi.fn(),
  findPostalAddress: vi.fn(),
  savePostalAddress: vi.fn(),
  sendListEmails: vi.fn(),
  createSendingBroadcast: vi.fn(),
  startBroadcastJob: vi.fn(),
  saveWelcomeEmail: vi.fn(),
  saveCartSettings: vi.fn(),
  saveReviewRequestSettings: vi.fn(),
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/guards", () => ({ requireCreator: m.requireCreator }));
vi.mock("@/lib/rate-limit", () => ({ rateLimitKey: (...parts: string[]) => parts.join(":"), takeRateLimit: m.takeRateLimit }));
vi.mock("@/lib/logger", () => ({ logger: m.logger }));
vi.mock("@/lib/env", () => ({ publicEnv: { NEXT_PUBLIC_APP_URL: "https://www.pickstall.store" } }));
vi.mock("@/lib/plans/access", () => ({ AUTOMATIONS_PRO: "Pro only", can: () => true, subscriberLimit: () => 1000 }));
vi.mock("@/lib/postal-address/queries", () => ({ findPostalAddress: m.findPostalAddress, savePostalAddress: m.savePostalAddress }));
vi.mock("@/lib/email/send", () => ({ sendListEmails: m.sendListEmails }));
vi.mock("@/lib/subscribers/queries", () => ({ countSubscribed: async () => 5 }));
vi.mock("@/lib/broadcasts/job", () => ({ startBroadcastJob: m.startBroadcastJob }));
vi.mock("@/lib/broadcasts/queries", () => ({ countBroadcastsStartedSince: async () => 0, createSendingBroadcast: m.createSendingBroadcast, markBroadcastFailed: vi.fn(), saveWelcomeEmail: m.saveWelcomeEmail }));
vi.mock("@/lib/abandoned-cart/queries", () => ({ saveCartSettings: m.saveCartSettings }));
vi.mock("@/lib/review-request/queries", () => ({ saveReviewRequestSettings: m.saveReviewRequestSettings }));

import { saveCartSettingsAction } from "@/lib/abandoned-cart/actions";
import { saveWelcomeEmailAction, sendBroadcastAction, sendTestListEmail } from "@/lib/broadcasts/actions";
import { savePostalAddressAction } from "@/lib/postal-address/actions";
import { formatPostalAddress, POSTAL_ADDRESS_LIMITS, POSTAL_ADDRESS_MISSING, postalAddressInput, postalAddressOf } from "@/lib/postal-address/rules";
import { saveReviewRequestSettingsAction } from "@/lib/review-request/actions";

const ADDRESS = { line1: "12 Main St", line2: null, city: "Surat", region: "Gujarat", postalCode: "395010", country: "India" };
const form = { line1: "12 Main St", line2: "", city: "Surat", region: "Gujarat", postalCode: "395010", country: "India", confirmed: true };
const email = { subject: "Hi", body: "News" };
const missing = { ok: false, error: POSTAL_ADDRESS_MISSING };

beforeEach(() => {
  vi.clearAllMocks();
  m.requireCreator.mockResolvedValue({ user: { id: "user-a", email: "maya@example.com" }, store: { id: "store-a", name: "Maya", access: { state: "trial" }, broadcastsBlocked: false } });
  m.takeRateLimit.mockResolvedValue(true);
  m.findPostalAddress.mockResolvedValue(ADDRESS);
  m.savePostalAddress.mockResolvedValue(true);
  m.createSendingBroadcast.mockResolvedValue("b1");
  m.startBroadcastJob.mockResolvedValue(true);
});

describe("postal address rules", () => {
  it("cleans the parts and keeps empty optional ones as null", () => {
    expect(postalAddressInput.parse({ ...form, line1: " <b>12</b>\n Main   St ", region: " ", postalCode: undefined })).toEqual({ ...ADDRESS, line1: "12 Main St", region: null, postalCode: null });
    expect(postalAddressInput.parse({ ...form, city: "સુરત" }).city).toBe("સુરત");
  });

  it("needs line 1, city, country and the confirmation, within the limits and without links", () => {
    const bad = [
      { ...form, line1: " " },
      { ...form, line1: "---" },
      { ...form, city: "" },
      { ...form, country: "<b></b>" },
      { ...form, confirmed: false },
      { ...form, line1: "x".repeat(POSTAL_ADDRESS_LIMITS.line1 + 1) },
      { ...form, line2: "https://evil.example" },
      { ...form, city: "www.evil.example" },
      { ...form, region: "a@b.co" },
    ];
    for (const value of bad) expect(postalAddressInput.safeParse(value).success).toBe(false);
  });

  it("formats on one line, and treats an incomplete saved address as missing", () => {
    expect(formatPostalAddress({ ...ADDRESS, line2: "Flat 4" })).toBe("12 Main St, Flat 4, Surat, Gujarat 395010, India");
    expect(formatPostalAddress({ ...ADDRESS, region: null, postalCode: null })).toBe("12 Main St, Surat, India");
    expect(postalAddressOf(ADDRESS)).toEqual(ADDRESS);
    for (const value of [undefined, null, "12 Main St", {}, { ...ADDRESS, country: "" }]) expect(postalAddressOf(value)).toBeNull();
  });
});

describe("saving the postal address", () => {
  it("saves on the session's store, whatever store id is sent", async () => {
    expect(await savePostalAddressAction({ ...form, storeId: "store-b" })).toEqual({ ok: true, data: { address: ADDRESS } });
    expect(m.savePostalAddress).toHaveBeenCalledWith("store-a", ADDRESS);
  });

  it("names the wrong field, is rate-limited and never logs the address", async () => {
    expect(await savePostalAddressAction({ ...form, city: "" })).toMatchObject({ ok: false, field: "city" });
    expect(await savePostalAddressAction({ ...form, confirmed: false })).toMatchObject({ ok: false, field: "confirmed" });
    m.takeRateLimit.mockResolvedValueOnce(false);
    expect(await savePostalAddressAction(form)).toMatchObject({ ok: false });
    expect(m.savePostalAddress).not.toHaveBeenCalled();
    m.savePostalAddress.mockRejectedValueOnce(new Error("failed for 12 Main St"));
    expect(await savePostalAddressAction(form)).toMatchObject({ ok: false });
    expect(m.logger.error).toHaveBeenCalled();
    expect(JSON.stringify(m.logger.error.mock.calls)).not.toContain("12 Main St");
  });
});

describe("marketing emails without an address", () => {
  it("sends no test or broadcast", async () => {
    m.findPostalAddress.mockResolvedValue(null);
    expect(await sendTestListEmail(email)).toMatchObject(missing);
    expect(await sendBroadcastAction(email)).toMatchObject(missing);
    expect(m.findPostalAddress).toHaveBeenCalledWith("store-a");
    expect(m.sendListEmails).not.toHaveBeenCalled();
    expect(m.createSendingBroadcast).not.toHaveBeenCalled();
    expect(m.startBroadcastJob).not.toHaveBeenCalled();
  });

  it("turns no automation on, but can always turn one off", async () => {
    m.findPostalAddress.mockResolvedValue(null);
    const actions = [
      [saveWelcomeEmailAction, m.saveWelcomeEmail],
      [saveCartSettingsAction, m.saveCartSettings],
      [saveReviewRequestSettingsAction, m.saveReviewRequestSettings],
    ] as const;
    for (const [action, save] of actions) {
      expect(await action({ enabled: true, ...email })).toMatchObject(missing);
      expect(save).not.toHaveBeenCalled();
      expect(await action({ enabled: false, ...email })).toMatchObject({ ok: true });
      expect(save).toHaveBeenCalledTimes(1);
    }
  });

  it("with an address: shows it in the test, saves it with the broadcast and allows automations", async () => {
    expect(await sendTestListEmail(email)).toMatchObject({ ok: true });
    const line = "12 Main St, Surat, Gujarat 395010, India";
    expect(m.sendListEmails).toHaveBeenCalledWith([expect.objectContaining({ text: expect.stringContaining(line), html: expect.stringContaining(line) })], expect.any(String));
    expect(await sendBroadcastAction(email)).toMatchObject({ ok: true });
    expect(m.createSendingBroadcast).toHaveBeenCalledWith("store-a", email, "maya@example.com", 5, ADDRESS, expect.any(Date));
    expect(await saveCartSettingsAction({ enabled: true, ...email })).toMatchObject({ ok: true });
  });
});
