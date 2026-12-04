import { describe, expect, it } from "vitest";

import { storeBioSchema, storeNameSchema } from "@/lib/stores/schemas";
import { hasControlChar } from "@/lib/text";

describe("hasControlChar", () => {
  it("finds control characters but not normal text", () => {
    expect(hasControlChar("Maya Patel")).toBe(false);
    expect(hasControlChar("Maya\u0007")).toBe(true);
    expect(hasControlChar("a\u007fb")).toBe(true);
    expect(hasControlChar("")).toBe(false);
  });

  it("can allow line breaks", () => {
    expect(hasControlChar("line one\nline two")).toBe(true);
    expect(hasControlChar("line one\r\nline two", { allowNewlines: true })).toBe(false);
    expect(hasControlChar("tab\there", { allowNewlines: true })).toBe(true);
  });
});

describe("storeNameSchema", () => {
  it("trims and accepts normal names", () => {
    expect(storeNameSchema.parse("  Maya's Budget Studio ")).toBe("Maya's Budget Studio");
  });

  it.each([
    ["empty", "   ", "Enter a store name."],
    ["too long", "x".repeat(61), "Use 60 characters or fewer."],
    ["a control character", "Maya\u0007", "Remove the special characters from the name."],
  ])("rejects %s", (_label, input, message) => {
    const result = storeNameSchema.safeParse(input);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(message);
  });
});

describe("storeBioSchema", () => {
  it("turns an empty bio into undefined", () => {
    expect(storeBioSchema.parse("")).toBeUndefined();
    expect(storeBioSchema.parse("   ")).toBeUndefined();
  });

  it("keeps line breaks inside a bio", () => {
    expect(storeBioSchema.parse("Line one\nLine two")).toBe("Line one\nLine two");
  });

  it("takes HTML tags out of a bio", () => {
    expect(storeBioSchema.parse("Simple plans. <script>alert(1)</script><b>Bold</b>")).toBe("Simple plans. alert(1)Bold");
    expect(storeBioSchema.parse("<br>")).toBeUndefined();
  });

  it("rejects an over-long bio and control characters", () => {
    expect(storeBioSchema.safeParse("x".repeat(201)).success).toBe(false);
    expect(storeBioSchema.safeParse("bad\u0000bio").success).toBe(false);
  });
});
