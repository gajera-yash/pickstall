import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const threadFindOne = vi.fn();
const threadUpdateOne = vi.fn(async () => ({ matchedCount: 0 }));
const messageInsert = vi.fn(async () => ({}));
const messageFind = vi.fn(() => ({ sort: () => ({ limit: () => ({ toArray: async () => [] }) }) }));
vi.mock("@/lib/db/collections", () => ({
  collections: async () => ({
    supportThreads: { findOne: threadFindOne, updateOne: threadUpdateOne },
    supportMessages: { insertOne: messageInsert, find: messageFind },
  }),
}));

import { HELP_ARTICLES } from "@/lib/support/articles";
import { askInput, cleanText, inboxFilterOf, matchArticles, startThreadInput, subjectFrom, SUPPORT_BODY_MAX, threadStamp } from "@/lib/support/rules";
import { addCreatorMessage, creatorThread, creatorThreadStamp, markCreatorRead } from "@/lib/support/store";

describe("help articles (D-163)", () => {
  it("have unique ids and dashboard links only", () => {
    expect(new Set(HELP_ARTICLES.map((article) => article.id)).size).toBe(HELP_ARTICLES.length);
    for (const article of HELP_ARTICLES) if (article.href) expect(article.href).toMatch(/^\/dashboard(\/|$)/);
  });

  it("finds the right article for common questions", () => {
    expect(matchArticles("How do I connect PayPal?")[0]?.id).toBe("connect-paypal");
    expect(matchArticles("how can I refund a buyer")[0]?.id).toBe("refund");
    expect(matchArticles("my product is not showing on my store")[0]?.id).toBe("product-not-showing");
    expect(matchArticles("can I use my own domain")[0]?.id).toBe("custom-domain");
  });

  it("finds nothing for an unrelated question, and at most three", () => {
    expect(matchArticles("zzzz qwerty")).toEqual([]);
    expect(matchArticles("paypal payments publish product plan refund fee design").length).toBeLessThanOrEqual(3);
  });
});

describe("support input rules (D-163)", () => {
  it("cleans typed text", () => {
    expect(cleanText("  hi\r\n\r\n\r\n\r\nthere\u0007 ")).toBe("hi\n\nthere");
  });

  it("takes the subject from the first line, cut to fit", () => {
    expect(subjectFrom("PayPal won't connect\nI tried twice")).toBe("PayPal won't connect");
    expect(subjectFrom("x".repeat(300)).length).toBeLessThanOrEqual(120);
    expect(subjectFrom("   ")).toBe("Help request");
  });

  it("limits the message length", () => {
    expect(askInput.safeParse({ question: "a" }).success).toBe(false);
    expect(askInput.safeParse({ question: "x".repeat(SUPPORT_BODY_MAX + 1) }).success).toBe(false);
    expect(askInput.safeParse({ question: "How do I publish?" }).success).toBe(true);
  });

  it("keeps only dashboard paths as the page it was asked from", () => {
    expect(startThreadInput.parse({ body: "Help me", pagePath: "/dashboard/settings/payments" }).pagePath).toBe("/dashboard/settings/payments");
    expect(startThreadInput.parse({ body: "Help me", pagePath: "https://evil.example/x" }).pagePath).toBeNull();
    expect(startThreadInput.parse({ body: "Help me", pagePath: "/dashboard?x=<script>" }).pagePath).toBeNull();
  });

  it("reads the inbox filter safely", () => {
    expect(inboxFilterOf("closed")).toBe("closed");
    expect(inboxFilterOf("$ne")).toBe("open");
  });
});

describe("support chats are the store's own (D-163)", () => {
  beforeEach(() => {
    threadFindOne.mockReset();
    threadUpdateOne.mockClear();
    messageInsert.mockClear();
  });

  it("opens a chat only together with the session's store id", async () => {
    threadFindOne.mockResolvedValue(null);
    expect(await creatorThread("store-a", "thread-of-b")).toBeNull();
    expect(threadFindOne.mock.calls[0]?.[0]).toEqual({ _id: "thread-of-b", storeId: "store-a" });
  });

  it("cannot write into another store's chat", async () => {
    threadUpdateOne.mockResolvedValueOnce({ matchedCount: 0 });
    expect(await addCreatorMessage("store-a", "thread-of-b", "hello")).toBe(false);
    expect((threadUpdateOne.mock.calls[0] as unknown as [Record<string, unknown>])[0]).toMatchObject({ _id: "thread-of-b", storeId: "store-a" });
    expect(messageInsert).not.toHaveBeenCalled();
  });

  it("marks read only the store's own chat", async () => {
    await markCreatorRead("store-a", "thread-1");
    expect((threadUpdateOne.mock.calls[0] as unknown as [Record<string, unknown>])[0]).toMatchObject({ _id: "thread-1", storeId: "store-a" });
  });

  it("checks for new messages only in the store's own chat", async () => {
    threadFindOne.mockResolvedValue(null);
    expect(await creatorThreadStamp("store-a", "thread-of-b")).toBeNull();
    expect(threadFindOne.mock.calls[0]?.[0]).toEqual({ _id: "thread-of-b", storeId: "store-a" });
  });
});

describe("live chat stamp (D-163)", () => {
  it("changes with a new message or a new state, and reads dates sent as text", () => {
    const at = new Date("2026-12-12T10:00:00Z");
    const base = threadStamp({ lastMessageAt: at, status: "open" });
    expect(threadStamp({ lastMessageAt: at.toISOString(), status: "open" })).toBe(base);
    expect(threadStamp({ lastMessageAt: new Date(at.getTime() + 1), status: "open" })).not.toBe(base);
    expect(threadStamp({ lastMessageAt: at, status: "answered" })).not.toBe(base);
  });
});
