import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Store activity (D-144): the real route's request checks, the pure rules, and what creators see.

const mocks = vi.hoisted(() => ({ record: vi.fn(), ipHash: vi.fn(), user: vi.fn(), warn: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/store-stats/record", () => ({ recordStoreStat: mocks.record }));
vi.mock("@/lib/request-ip", () => ({ getClientIpHash: mocks.ipHash }));
vi.mock("@/lib/auth/guards", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/lib/logger", () => ({ logger: { warn: mocks.warn, error: vi.fn(), info: vi.fn() } }));
vi.mock("@/lib/app-origin", () => ({ appOriginFrom: () => "https://pickstall.test" }));

import { POST } from "@/app/api/store-stats/route";
import { StoreActivityCard, StoreActivityStats } from "@/components/dashboard/store-activity-card";
import { analyticsHref, isBot, lastUtcDays, STORE_STATS_MAX_BYTES, storeStatInput } from "@/lib/store-stats/rules";

const view = { event: "store_view", store: "maya" };
const ORIGIN = { origin: "https://pickstall.test", "user-agent": "Chrome" };

function post(body: unknown, headers: Record<string, string> = ORIGIN) {
  return POST(new NextRequest("https://pickstall.test/api/store-stats", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers }));
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.record.mockResolvedValue(true);
  mocks.ipHash.mockResolvedValue("iphash");
  mocks.user.mockResolvedValue({ id: "user-1", email: "a@example.com" });
});

describe("POST /api/store-stats", () => {
  it("passes on only the checked event and what the limits need", async () => {
    const response = await post({ event: "buy_click", store: "maya", product: "guide" }, { ...ORIGIN, "sec-fetch-site": "same-origin" });
    expect([response.status, await response.text(), response.headers.get("cache-control")]).toEqual([204, "", "no-store"]);
    expect(response.headers.get("set-cookie")).toBeNull();
    const [input, visitor] = mocks.record.mock.calls[0]!;
    expect(input).toEqual({ event: "buy_click", store: "maya", product: "guide" });
    expect(visitor).toMatchObject({ ipHash: "iphash", userAgent: "Chrome" });
    expect(mocks.user).not.toHaveBeenCalled(); // the session is read only when it is needed
    expect(await visitor.userId()).toBe("user-1");
  });

  it.each<[string, Record<string, string>]>([
    ["another site", { origin: "https://evil.test" }],
    ["no origin", {}],
    ["a hidden origin", { origin: "null" }],
    ["a hidden origin from another site", { origin: "null", "sec-fetch-site": "cross-site" }],
    ["our origin, but sent from another site", { origin: "https://pickstall.test", "sec-fetch-site": "cross-site" }],
  ])("refuses %s", async (_name, headers) => {
    expect((await post(view, headers)).status).toBe(403);
    expect(mocks.record).not.toHaveBeenCalled();
  });

  it("accepts a hidden origin only when the browser says it is our own page", async () => {
    expect((await post(view, { origin: "null", "sec-fetch-site": "same-origin" })).status).toBe(204);
    expect(mocks.record).toHaveBeenCalledTimes(1);
  });

  it("refuses broken, oversized and unexpected messages", async () => {
    expect((await post("not json")).status).toBe(400);
    expect((await post("x".repeat(STORE_STATS_MAX_BYTES + 1))).status).toBe(413);
    const bad = [
      null,
      [],
      { store: "maya" },
      { event: "sale", store: "maya" },
      { event: "store_view", store: { $gt: "" } },
      { event: "store_view", store: "Maya/../x" },
      { event: "product_view", store: "maya" },
      { ...view, count: 1000 },
      { ...view, storeId: "someone-else" },
    ];
    for (const body of bad) expect((await post(body)).status).toBe(400);
    expect(mocks.record).not.toHaveBeenCalled();
  });

  it("answers the same when nothing is counted or the database fails, and logs no visitor data", async () => {
    mocks.record.mockResolvedValueOnce(false);
    expect((await post(view)).status).toBe(204);
    mocks.record.mockRejectedValueOnce(new Error("iphash maya secret"));
    const failed = await post(view);
    expect([failed.status, await failed.text()]).toEqual([204, ""]);
    expect(JSON.stringify(mocks.warn.mock.calls)).not.toMatch(/iphash|maya|secret/);
  });

  it("does not count when the browser asks not to be tracked", async () => {
    expect((await post(view, { ...ORIGIN, "sec-gpc": "1" })).status).toBe(204);
    expect(mocks.record).not.toHaveBeenCalled();
    expect(mocks.ipHash).not.toHaveBeenCalled();
  });
});

describe("rules", () => {
  it("keep messages small enough for the longest slugs", () => {
    const longest = { event: "product_view", store: "s".repeat(30), product: "p".repeat(60) };
    expect(storeStatInput.safeParse(longest).success).toBe(true);
    expect(JSON.stringify(longest).length).toBeLessThan(STORE_STATS_MAX_BYTES);
  });

  it("know bots and tools, but not real phones and in-app browsers", () => {
    for (const bot of ["Googlebot/2.1", "Mozilla/5.0 (compatible; bingbot/2.0)", "GPTBot/1.0", "ChatGPT-User/1.0", "facebookexternalhit/1.1", "curl/8.0", "python-requests/2", "HeadlessChrome/142", "Twitterbot/1.0", "", null]) {
      expect([bot, isBot(bot)]).toEqual([bot, true]);
    }
    const people = [
      "Mozilla/5.0 (Linux; Android 13; CUBOT NOTE 21) AppleWebKit/537.36 Chrome/142 Mobile Safari/537.36",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 350.0",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) [FBAN/FBIOS;FBAV/490.0]",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15",
      "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0",
    ];
    for (const person of people) expect([person, isBot(person)]).toEqual([person, false]);
  });

  it("list UTC days across a month and a leap day", () => {
    expect(lastUtcDays(3, new Date("2028-03-01T00:30:00Z"))).toEqual(["2028-03-01", "2028-02-29", "2028-02-28"]);
    expect(new Set(lastUtcDays(90, new Date("2026-11-30T23:59:59Z"))).size).toBe(90);
  });
});

describe("what creators see", () => {
  const stats = { storeViews: 1234, productViews: 56, buyClicks: 7 };
  const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

  it("the three totals, since when, and that they are not people", () => {
    const shown = text(renderToStaticMarkup(createElement(StoreActivityStats, { stats })));
    for (const part of ["Store views", "1,234", "Product views", "56", "Buy clicks", "7", "Counted since Nov 30, 2026", "not unique people"]) expect(shown).toContain(part);
    expect(shown).not.toMatch(/visit|conversion|%|No activity yet/i);
  });

  it("an error instead of zeros when loading fails, and a message when there is nothing yet", () => {
    const failed = renderToStaticMarkup(createElement(StoreActivityStats, { stats: null }));
    expect(failed).toContain('role="alert"');
    expect(text(failed)).not.toMatch(/Store views|\b0\b/);
    expect(text(renderToStaticMarkup(createElement(StoreActivityStats, { stats: { storeViews: 0, productViews: 0, buyClicks: 0 } })))).toContain("No activity yet");
  });

  it("a 30 / 90 day switch that keeps the other card's period", () => {
    const html = renderToStaticMarkup(createElement(StoreActivityCard, { stats, period: 90, sources: 30 }));
    expect(html).toContain(analyticsHref({ sources: 30, activity: 30 }).replace("&", "&amp;"));
    expect(html).toMatch(/aria-current="page"[^>]*>90 days|90<!-- --> days/);
  });
});
