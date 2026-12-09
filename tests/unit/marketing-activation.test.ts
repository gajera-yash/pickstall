import { describe, expect, it, vi } from "vitest";

// D-157: where a creator is stuck, when a nudge is due, the honesty checks, the template (which must
// pass its own checks), the AI fallback, the email (escaped, with the stop link) and the admin guard.

const guard = vi.hoisted(() => ({ requireAdmin: vi.fn() }));
const coach = vi.hoisted(() => ({
  writeDueNudges: vi.fn(),
  sendNudge: vi.fn(),
  updateNudge: vi.fn(),
  skipNudge: vi.fn(),
  stopCoachForStore: vi.fn(),
  setCoachAutoSend: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/admin/guard", () => guard);
vi.mock("@/lib/marketing/activation/coach", () => coach);
vi.mock("@/lib/rate-limit", () => ({ rateLimitKey: (...parts: string[]) => parts.join(":"), takeRateLimit: vi.fn(async () => true) }));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn(), warn: vi.fn() } }));
vi.mock("@/lib/env.server", () => ({ serverEnv: {} }));

import { GroqError } from "@/lib/marketing/ai/groq-writer";
import { saveNudgeAction, sendNudgeAction } from "@/lib/marketing/activation/actions";
import { renderNudgeEmail } from "@/lib/marketing/activation/email";
import { NUDGE_STEPS, dueNudge, nudgeNumbers, nudgeProblem, stuckStep, tidyNudge, type NudgeBrief } from "@/lib/marketing/activation/rules";
import { templateNudge } from "@/lib/marketing/activation/template";
import { writeNudge, type NudgeWriter } from "@/lib/marketing/activation/writer";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = new Date("2026-12-09T05:00:00.000Z");
const NUDGE_ID = "6f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f";

function brief(overrides: Partial<NudgeBrief> = {}): NudgeBrief {
  return { step: "no_payments", number: 1, firstName: "Maya", storeName: "Maya's Templates", productCount: 2, voiceExamples: [], ...overrides };
}

describe("where a creator is stuck", () => {
  it("names the first step not done", () => {
    expect(stuckStep({ productCount: 0, paymentConnected: false, published: false })).toBe("no_product");
    expect(stuckStep({ productCount: 2, paymentConnected: false, published: false })).toBe("no_payments");
    expect(stuckStep({ productCount: 2, paymentConnected: true, published: false })).toBe("not_published");
    expect(stuckStep({ productCount: 0, paymentConnected: false, published: true })).toBeNull();
  });
});

describe("when a nudge is due", () => {
  const created = (hoursAgo: number) => new Date(NOW.getTime() - hoursAgo * HOUR);

  it("first nudge from 48 hours to 14 days after signup", () => {
    expect(dueNudge(created(47), [], NOW)).toBeNull();
    expect(dueNudge(created(49), [], NOW)).toBe(1);
    expect(dueNudge(created(15 * 24), [], NOW)).toBeNull();
  });

  it("second nudge only 5 days after a sent first, and never a third", () => {
    const sent = (daysAgo: number) => [{ number: 1 as const, status: "sent" as const, sentAt: new Date(NOW.getTime() - daysAgo * DAY) }];
    expect(dueNudge(created(8 * 24), sent(4), NOW)).toBeNull();
    expect(dueNudge(created(8 * 24), sent(5), NOW)).toBe(2);
    expect(dueNudge(created(8 * 24), [...sent(6), { number: 2, status: "sent", sentAt: NOW }], NOW)).toBeNull();
    expect(dueNudge(created(8 * 24), [{ number: 1, status: "draft" }], NOW)).toBeNull();
    expect(dueNudge(created(8 * 24), [{ number: 1, status: "skipped" }], NOW)).toBeNull();
  });
});

describe("honesty checks and the template", () => {
  it.each(NUDGE_STEPS.flatMap((step) => [1, 2].map((number) => [step, number] as const)))("%s, nudge %i passes its own checks", (step, number) => {
    const value = brief({ step, number: number as 1 | 2 });
    const email = tidyNudge(templateNudge(value));
    expect(nudgeProblem(email, nudgeNumbers(value))).toBeNull();
    expect(email.body).toContain("Hi Maya,");
  });

  it("rejects links, invented numbers and fee claims", () => {
    const allowed = nudgeNumbers(brief());
    const good = templateNudge(brief());
    expect(nudgeProblem({ ...good, body: `${good.body}\nSee https://pickstall.store/dashboard` }, allowed)).toMatch(/link/);
    expect(nudgeProblem({ ...good, body: `${good.body}\nOver 500 creators set this up last week.` }, allowed)).toMatch(/500/);
    expect(nudgeProblem({ ...good, body: `${good.body}\nPickstall has no fees at all.` }, allowed)).toMatch(/fee claim/);
    expect(nudgeProblem({ ...good, subject: "Hi" }, allowed)).toMatch(/Subject/);
  });

  it("greets without a name", () => {
    expect(templateNudge(brief({ firstName: null })).body.startsWith("Hi there,")).toBe(true);
  });
});

function fakeWriter(results: ({ subject: string; body: string } | Error)[]): NudgeWriter & { calls: number } {
  const writer = {
    name: "groq" as const,
    model: "test-model",
    calls: 0,
    write: async () => {
      const next = results[Math.min(writer.calls, results.length - 1)]!;
      writer.calls += 1;
      if (next instanceof Error) throw next;
      return next;
    },
  };
  return writer;
}

describe("AI writer and fallback", () => {
  const good = templateNudge(brief());

  it("keeps a clean AI email", async () => {
    const result = await writeNudge(brief(), fakeWriter([{ subject: "Your PayPal step", body: good.body }]));
    expect(result).toMatchObject({ writer: "groq", note: null, subject: "Your PayPal step" });
  });

  it("tries again once, then uses the template with a note", async () => {
    const writer = fakeWriter([{ subject: "Quick one", body: `${good.body}\nVisit www.example.com today.` }]);
    const result = await writeNudge(brief(), writer);
    expect(writer.calls).toBe(2);
    expect(result).toMatchObject({ writer: "template", note: expect.stringMatching(/link/) });
  });

  it("does not retry when Groq's limit is used up", async () => {
    const writer = fakeWriter([new GroqError("rate_limited", "Groq's free limit is used up for now.")]);
    const result = await writeNudge(brief(), writer);
    expect(writer.calls).toBe(1);
    expect(result.writer).toBe("template");
  });
});

describe("the sent email", () => {
  it("escapes the text and carries the step button and the stop link", () => {
    const email = renderNudgeEmail({ subject: "Hi\nthere", body: "Hello <b>Maya</b>\n\nSecond paragraph", buttonLabel: "Connect payments", buttonUrl: "https://pickstall.test/dashboard/settings/payments", stopUrl: "https://pickstall.test/coach/stop/abc" });
    expect(email.subject).toBe("Hi there");
    expect(email.html).not.toContain("<b>Maya</b>");
    expect(email.html).toContain("&lt;b&gt;Maya&lt;/b&gt;");
    expect(email.html).toContain("https://pickstall.test/dashboard/settings/payments");
    expect(email.text).toContain("No more setup tips: https://pickstall.test/coach/stop/abc");
  });
});

describe("coach actions", () => {
  it("need an admin with the growth section", async () => {
    guard.requireAdmin.mockRejectedValueOnce(new Error("NEXT_REDIRECT"));
    await expect(sendNudgeAction({ nudgeId: NUDGE_ID })).rejects.toThrow();
    expect(coach.sendNudge).not.toHaveBeenCalled();
    guard.requireAdmin.mockResolvedValue({ id: "admin-1", username: "founder", role: "owner", sections: [] });
    await sendNudgeAction({ nudgeId: NUDGE_ID });
    expect(guard.requireAdmin).toHaveBeenLastCalledWith("growth");
  });

  it("explains why a send did not happen", async () => {
    guard.requireAdmin.mockResolvedValue({ id: "admin-1", username: "founder", role: "owner", sections: [] });
    coach.sendNudge.mockResolvedValueOnce({ ok: false, reason: "store_moved_on" });
    expect(await sendNudgeAction({ nudgeId: NUDGE_ID })).toMatchObject({ ok: false, error: expect.stringMatching(/published/) });
  });

  it("refuses an edit that is too short", async () => {
    guard.requireAdmin.mockResolvedValue({ id: "admin-1", username: "founder", role: "owner", sections: [] });
    expect(await saveNudgeAction({ nudgeId: NUDGE_ID, subject: "Hello there", body: "Too short" })).toMatchObject({ ok: false });
    expect(coach.updateNudge).not.toHaveBeenCalled();
  });
});
