import { beforeEach, describe, expect, it, vi } from "vitest";

// QA sheet fixes (2026-11-30): several form errors at once, social usernames, the store's product
// order in previews, and the dashboard search staying inside one store.

const q = vi.hoisted(() => ({ listProducts: vi.fn(), listOrders: vi.fn(), listCustomers: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/products/queries", () => ({ listProducts: q.listProducts }));
vi.mock("@/lib/orders/creator-queries", () => ({ listOrders: q.listOrders, listCustomers: q.listCustomers }));
vi.mock("@/lib/stores/public", () => ({ lessonCountsOf: vi.fn() }));

import { searchStore } from "@/lib/dashboard/search";
import { publishedInStoreOrder } from "@/lib/dashboard/store-preview";
import { pixelsInput } from "@/lib/pixels/rules";
import { errorFor, fieldErrors, firstIssuePerField } from "@/lib/result";
import { checkSocialValue } from "@/lib/stores/social-handles";

describe("form errors", () => {
  it("returns every wrong field at once", () => {
    const parsed = pixelsInput.safeParse({ metaPixelId: "abc", googleTagId: "XX-123" });
    const result = fieldErrors(firstIssuePerField(parsed.error?.issues ?? []));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(errorFor(result, "metaPixelId")).toMatch(/only digits/);
    expect(errorFor(result, "googleTagId")).toMatch(/looks like G-/);
  });

  it("keeps the first message of a field and skips issues without one", () => {
    const issues = [
      { path: ["name"], message: "first" },
      { path: ["name"], message: "second" },
      { path: [], message: "form" },
      { path: [0], message: "row" },
    ];
    expect(firstIssuePerField(issues)).toEqual({ name: "first" });
  });
});

describe("social usernames", () => {
  it("refuses a platform's own address, and still reads a username from a profile link", () => {
    for (const value of ["youtube.com", "www.youtube.com", "@YouTube.com"]) {
      expect(checkSocialValue("youtube", value)).toEqual({ ok: false, error: "Type your username, not the website address." });
    }
    expect(checkSocialValue("instagram", "instagram.com")).toMatchObject({ ok: false });
    expect(checkSocialValue("youtube", "https://youtube.com/@abc")).toEqual({ ok: true, url: "https://www.youtube.com/@abc" });
    expect(checkSocialValue("instagram", "maya.designs")).toMatchObject({ ok: true });
  });
});

describe("preview order", () => {
  it("shows published products in the public store's order", () => {
    const product = (id: string, sortOrder: number, day: number, status = "published") => ({ _id: id, sortOrder, createdAt: new Date(Date.UTC(2026, 10, day)), status });
    const list = [product("new", 0, 9), product("draft", 0, 1, "draft"), product("last", 1, 1), product("old", 0, 2)];
    expect(publishedInStoreOrder(list as never).map((item) => item._id)).toEqual(["old", "new", "last"]);
  });
});

describe("dashboard search", () => {
  const order = (id: string, day: number) => ({ id, title: "QA Test", buyerName: "Yash", totalCents: 999, currency: "usd", createdAt: new Date(Date.UTC(2026, 10, day)) });

  beforeEach(() => {
    vi.clearAllMocks();
    q.listProducts.mockResolvedValue([
      { _id: "p1", title: "QA Test Product", status: "published" },
      { _id: "p2", title: "Other", status: "draft" },
    ]);
    q.listOrders.mockImplementation(async (_store: string, options: { product?: string }) => ({ orders: options.product ? [order("order-2", 2), order("order-1", 1)] : [order("order-1", 1)] }));
    q.listCustomers.mockResolvedValue({ customers: [{ key: "order-1", name: "Yash Gajera", email: "yash@example.com" }] });
  });

  it("finds products, their orders (each once, newest first) and customers, only in the given store", async () => {
    const found = await searchStore("store-a", "qa TEST");
    expect(found.products.map((hit) => hit.href)).toEqual(["/dashboard/products/p1"]);
    expect(found.orders.map((hit) => hit.id)).toEqual(["order-2", "order-1"]);
    expect(found.customers[0]).toMatchObject({ title: "Yash Gajera", href: "/dashboard/customers?customer=order-1" });
    for (const call of [...q.listProducts.mock.calls, ...q.listOrders.mock.calls, ...q.listCustomers.mock.calls]) expect(call[0]).toBe("store-a");
    // No buyer email ever goes into a link.
    expect([...found.products, ...found.orders, ...found.customers].some((hit) => hit.href.includes("@"))).toBe(false);
  });
});
