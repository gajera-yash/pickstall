import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// The founding offer's words (D-143): fixed texts never state it, live ones never promise a spot
// number, and new outreach and social texts mention it only while a spot is free.

vi.mock("server-only", () => ({}));
vi.mock("@/lib/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn() }));

import { FAQ, FOUNDING_LIMITS, PLANS } from "@/components/landing/content";
import { FoundingCoupon } from "@/components/landing/founding-coupon";
import { FoundingSignupNotice } from "@/components/landing/founding-meter";
import { GET as llmsFull } from "@/app/llms-full.txt/route";
import { FOUNDING_SPOTS, PLAN_LIMITS, TRIAL_DAYS } from "@/lib/config";
import { draftProblem, mentionsFounding } from "@/lib/marketing/ai/checks";
import { draftSystemPrompt } from "@/lib/marketing/ai/prompt";
import { templateDraft } from "@/lib/marketing/ai/template-writer";
import type { DraftInput, DraftWriter } from "@/lib/marketing/ai/types";
import { writeDraft } from "@/lib/marketing/ai/writer";
import { contentSystemPrompt } from "@/lib/marketing/content/prompt";
import { TOPICS, topicFor } from "@/lib/marketing/content/topics";
import { templateContent } from "@/lib/marketing/content/template";
import { writeContent } from "@/lib/marketing/content/writer";
import { foundingStatusFrom } from "@/lib/plans/access";
import { KEY_FACTS } from "@/lib/seo/site-facts";

const open = foundingStatusFrom({ taken: [1, 2], unnumbered: 0 });
const closed = foundingStatusFrom({ taken: [], unnumbered: FOUNDING_SPOTS });

describe("fixed texts", () => {
  it("never state the founding offer (FAQ, search data, AI files)", async () => {
    expect(mentionsFounding(...FAQ.map((item) => item.a), ...KEY_FACTS)).toBe(false);
    expect(mentionsFounding(await llmsFull().text())).toBe(false);
  });
});

describe("live texts", () => {
  it("state the real limits and no promised spot number", () => {
    const { maxCourses, videoHours } = PLAN_LIMITS.trial;
    expect(FOUNDING_LIMITS).toBe(`Up to ${maxCourses} courses, ${videoHours} hours of video and 1,000 email subscribers`);
    const plan = PLANS.find((item) => item.id === "founding");
    expect(plan?.items.map((item) => item.text)).toContain(FOUNDING_LIMITS);
    for (const html of [renderToStaticMarkup(createElement(FoundingCoupon, { founding: open })), renderToStaticMarkup(createElement(FoundingSignupNotice, { founding: open }))]) {
      expect(html).not.toMatch(/spot #|All Pro tools/i);
      expect(html).toContain(`8 of ${FOUNDING_SPOTS} founding spots remaining`);
    }
  });

  it("show the right signup notice: offer, trial, or neither for a returning creator", () => {
    const notice = (founding: typeof open, returning = false) => renderToStaticMarkup(createElement(FoundingSignupNotice, { founding, returning }));
    expect(notice(open)).toContain("6 months free for new creators");
    expect(notice(closed)).toContain(`${TRIAL_DAYS}-day`);
    expect(notice(closed)).not.toContain("Founding offer");
    expect(notice(open, true)).toContain("free trial or a founding spot");
    expect(notice(open, true)).not.toContain("months free");
  });
});

describe("outreach and social texts", () => {
  const input: DraftInput = { firstName: "Maya", topic: "templates", tool: "none", toolLabel: null, followerBand: null, country: null, voiceExamples: [] };
  const tools = ["stan", "gumroad", "linktree", "beacons", "koji", "none", "other"] as const;

  it("templates: the offer only while open, never a reserved spot, always within the rules", () => {
    for (const tool of tools) {
      for (const foundingOpen of [true, false, undefined]) {
        const draft = templateDraft({ ...input, tool, foundingOpen });
        expect(draftProblem(draft)).toBeNull();
        expect(mentionsFounding(draft.firstMessage, draft.followUp)).toBe(foundingOpen === true);
        expect(draft.followUp).not.toMatch(/spot is yours/);
      }
    }
  });

  it("refuse an AI text that mentions a closed offer, and use the template", async () => {
    const writer: DraftWriter = {
      name: "groq",
      model: "test",
      write: async () => ({ firstMessage: "Hey Maya! I have a founding spot for you on Pickstall. Want a look?", followUp: "It is free for the first six months, no pressure at all." }),
    };
    expect(await writeDraft(input, writer)).toMatchObject({ writer: "template", note: expect.stringMatching(/founding offer/) });
    expect(await writeDraft({ ...input, foundingOpen: true }, writer)).toMatchObject({ writer: "groq" });

    const brief = { day: "2026-11-30", pillar: "tips" as const, ...TOPICS.tips[0]!, numbers: [], update: null, voiceExamples: [] };
    const posts = { name: "groq" as const, model: "test", write: async () => ({ ...templateContent(brief), facebook: "Founding creators get 6 months free. Come and take a look today." }) };
    expect(await writeContent(brief, posts)).toMatchObject({ writer: "template", note: expect.stringMatching(/founding offer/) });
    expect(await writeContent({ ...brief, foundingOpen: true }, posts)).toMatchObject({ writer: "groq" });
  });

  it("the AI instructions and the topic list follow the offer", () => {
    for (const prompt of [draftSystemPrompt, contentSystemPrompt]) {
      expect(prompt([], true)).toContain("Founding offer");
      expect(prompt([])).toContain("Never mention a founding offer");
    }
    const topics = (isOpen: boolean) => TOPICS.story.map((_, index) => topicFor("story", index, isOpen).topic);
    expect(topics(true)).toContain("The founding creators offer");
    expect(topics(false)).not.toContain("The founding creators offer");
  });

  it("recognise the offer without flagging normal posts", () => {
    expect(mentionsFounding("Get 6 months free", "x")).toBe(true);
    expect(mentionsFounding("free for six months")).toBe(true);
    expect(mentionsFounding("I'm the founder. Start with a 30-day free trial.")).toBe(false);
  });
});
