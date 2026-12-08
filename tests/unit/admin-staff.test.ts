import { beforeEach, describe, expect, it, vi } from "vitest";

// Admin staff users and section access (D-155): passwords, sign-in, sessions, guards and the
// owner-only Team actions, against a small in-memory stand-in for the two collections.

type Doc = Record<string, unknown> & { _id: string };
const matches = (doc: Doc, filter: Record<string, unknown>) =>
  Object.entries(filter).every(([key, value]) => {
    if (value && typeof value === "object" && "$gt" in value) return (doc[key] as Date) > (value as { $gt: Date }).$gt;
    return doc[key] === value;
  });
function fakeCollection() {
  const docs: Doc[] = [];
  return {
    docs,
    insertOne: vi.fn(async (doc: Doc) => {
      if ("usernameKey" in doc && docs.some((other) => other.usernameKey === doc.usernameKey)) throw Object.assign(new MongoServerErrorStub("dup"), { code: 11000 });
      docs.push({ ...doc });
      return {};
    }),
    findOne: vi.fn(async (filter: Record<string, unknown>) => docs.find((doc) => matches(doc, filter)) ?? null),
    updateOne: vi.fn(async (filter: Record<string, unknown>, update: { $set: Record<string, unknown> }) => {
      const doc = docs.find((item) => matches(item, filter));
      if (doc) Object.assign(doc, update.$set);
      return { matchedCount: doc ? 1 : 0 };
    }),
    deleteOne: vi.fn(async (filter: Record<string, unknown>) => {
      const index = docs.findIndex((doc) => matches(doc, filter));
      if (index >= 0) docs.splice(index, 1);
      return { deletedCount: index >= 0 ? 1 : 0 };
    }),
    deleteMany: vi.fn(async (filter: Record<string, unknown>) => {
      for (let index = docs.length - 1; index >= 0; index--) if (matches(docs[index] as Doc, filter)) docs.splice(index, 1);
      return {};
    }),
  };
}
const { MongoServerErrorStub } = vi.hoisted(() => ({
  MongoServerErrorStub: class MongoServerErrorStub extends Error {
    code = 0;
  },
}));

const db = vi.hoisted(() => ({ adminUsers: null as unknown, adminSessions: null as unknown }));
const env = vi.hoisted(() => ({ ADMIN_USERNAME: "founder" as string | undefined, ADMIN_PASSWORD: "owner password here" as string | undefined }));
const cookieJar = vi.hoisted(() => ({ value: undefined as string | undefined, set: vi.fn(), delete: vi.fn() }));
const audit = vi.hoisted(() => ({ recordAudit: vi.fn(async () => undefined) }));
vi.mock("server-only", () => ({}));
vi.mock("mongodb", () => ({ MongoServerError: MongoServerErrorStub }));
vi.mock("@/lib/env.server", () => ({ serverEnv: env }));
vi.mock("@/lib/db/collections", () => ({ collections: vi.fn(async () => db) }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (cookieJar.value ? { value: cookieJar.value } : undefined), set: cookieJar.set, delete: cookieJar.delete }) }));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));
vi.mock("@/lib/audit/log", () => audit);
vi.mock("@/lib/rate-limit", () => ({ rateLimitKey: (...parts: string[]) => parts.join(":"), takeRateLimit: vi.fn(async () => true) }));
vi.mock("@/lib/request-ip", () => ({ getClientIpHash: vi.fn(async () => "iphash") }));

import { checkAdminLogin, checkOwnerLogin, createAdminSession, findSessionAdmin } from "@/lib/admin/accounts";
import { requireAdmin, requireOwner } from "@/lib/admin/guard";
import { hashPassword, verifyPassword } from "@/lib/admin/passwords";
import { ADMIN_SECTIONS, canAccess, cleanSections, homePathFor } from "@/lib/admin/permissions";
import { changeOwnPasswordAction, createStaffAction, updateStaffAction } from "@/lib/admin/staff-actions";
import { createStaff, setStaffActive, setStaffPassword } from "@/lib/admin/staff";
import { changeOwnPasswordInput, createStaffInput } from "@/lib/admin/staff-rules";

const STAFF_PASSWORD = "staff password 1";
let users: ReturnType<typeof fakeCollection>;
let sessions: ReturnType<typeof fakeCollection>;

/** Signs in through the real login check and puts the session token in the cookie jar. */
async function signIn(username: string, password: string) {
  const login = await checkAdminLogin(username, password);
  if (!login) throw new Error("sign-in failed");
  const { token } = await createAdminSession(login, "iphash");
  cookieJar.value = token;
  return token;
}

beforeEach(() => {
  vi.clearAllMocks();
  users = fakeCollection();
  sessions = fakeCollection();
  db.adminUsers = users;
  db.adminSessions = sessions;
  env.ADMIN_USERNAME = "founder";
  env.ADMIN_PASSWORD = "owner password here";
  cookieJar.value = undefined;
});

describe("sections (D-155)", () => {
  it("lets the owner open everything and staff only their sections", () => {
    expect(ADMIN_SECTIONS.every((section) => canAccess({ role: "owner", sections: [] }, section))).toBe(true);
    expect(canAccess({ role: "staff", sections: ["orders"] }, "orders")).toBe(true);
    expect(canAccess({ role: "staff", sections: ["orders"] }, "finance")).toBe(false);
  });

  it("sends staff to their first section, or Account when they have none", () => {
    expect(homePathFor({ role: "owner", sections: [] })).toBe("/admin");
    expect(homePathFor({ role: "staff", sections: ["products", "growth"] })).toBe("/admin/growth");
    expect(homePathFor({ role: "staff", sections: [] })).toBe("/admin/account");
  });

  it("keeps known sections only, once, in menu order", () => {
    expect(cleanSections(["orders", "team", "orders", "overview", 3])).toEqual(["overview", "orders"]);
  });
});

describe("staff passwords (D-155)", () => {
  it("hash with a salt and verify only the right password", async () => {
    const one = await hashPassword(STAFF_PASSWORD);
    const two = await hashPassword(STAFF_PASSWORD);
    expect(one).toMatch(/^scrypt\$16384\$8\$1\$/);
    expect(one).not.toBe(two);
    expect(one).not.toContain(STAFF_PASSWORD);
    expect(await verifyPassword(STAFF_PASSWORD, one)).toBe(true);
    expect(await verifyPassword("staff password 2", one)).toBe(false);
    expect(await verifyPassword(STAFF_PASSWORD, "scrypt$1$2$3$bad")).toBe(false);
    expect(await verifyPassword(STAFF_PASSWORD, "plain")).toBe(false);
  });
});

describe("staff form rules (D-155)", () => {
  it("needs a clean username, a long password and at least one section", () => {
    const parsed = createStaffInput.safeParse({ username: "a b", password: "short", sections: ["team"] });
    expect(parsed.success).toBe(false);
    const fields = new Set(parsed.error?.issues.map((issue) => issue.path[0]));
    expect(fields).toEqual(new Set(["username", "password", "sections"]));
    expect(createStaffInput.parse({ username: " riya.ops ", password: STAFF_PASSWORD, sections: ["orders", "overview"] })).toEqual({ username: "riya.ops", password: STAFF_PASSWORD, sections: ["overview", "orders"] });
  });

  it("checks that the new password is typed twice the same", () => {
    const parsed = changeOwnPasswordInput.safeParse({ current: "old one here", next: "new password 1", confirm: "new password 2" });
    expect(parsed.error?.issues[0]?.path).toEqual(["confirm"]);
  });
});

describe("staff sign-in and sessions (D-155)", () => {
  it("signs a staff user in with their own sections", async () => {
    await createStaff({ username: "Riya", password: STAFF_PASSWORD, sections: ["orders"] }, "admin:founder");
    const login = await checkAdminLogin("riya", STAFF_PASSWORD);
    expect(login?.adminId).toMatch(/^staff:/);
    await signIn("riya", STAFF_PASSWORD);
    const admin = await requireAdmin("orders");
    expect(admin).toMatchObject({ username: "Riya", role: "staff", sections: ["orders"] });
    expect(JSON.stringify(sessions.docs)).not.toContain(STAFF_PASSWORD);
  });

  it("refuses a wrong password, a turned-off user and the owner's name", async () => {
    const created = await createStaff({ username: "riya", password: STAFF_PASSWORD, sections: ["orders"] }, "admin:founder");
    if (created === "taken") throw new Error("taken");
    expect(await checkAdminLogin("riya", "wrong password!")).toBeNull();
    await setStaffActive(created.id, false);
    expect(await checkAdminLogin("riya", STAFF_PASSWORD)).toBeNull();
    users.docs.push({ ...(users.docs[0] as Doc), _id: "x", usernameKey: "founder", active: true });
    expect(await checkAdminLogin("founder", STAFF_PASSWORD)).toBeNull();
    expect(await checkAdminLogin("nobody", STAFF_PASSWORD)).toBeNull();
  });

  it("ends sessions when the password changes or the user is turned off", async () => {
    const created = await createStaff({ username: "riya", password: STAFF_PASSWORD, sections: ["orders"] }, "admin:founder");
    if (created === "taken") throw new Error("taken");
    const token = await signIn("riya", STAFF_PASSWORD);
    expect(await findSessionAdmin(token)).not.toBeNull();
    await setStaffPassword(created.id, "another password");
    expect(await findSessionAdmin(token)).toBeNull();

    const again = await signIn("riya", "another password");
    await setStaffActive(created.id, false);
    expect(await findSessionAdmin(again)).toBeNull();
  });

  it("reads changed sections on the next request", async () => {
    const created = await createStaff({ username: "riya", password: STAFF_PASSWORD, sections: ["orders"] }, "admin:founder");
    if (created === "taken") throw new Error("taken");
    const token = await signIn("riya", STAFF_PASSWORD);
    (users.docs[0] as Doc).sections = ["finance"];
    expect((await findSessionAdmin(token))?.sections).toEqual(["finance"]);
  });
});

describe("guards (D-155)", () => {
  it("send staff away from sections they can't open and from the Team page", async () => {
    await createStaff({ username: "riya", password: STAFF_PASSWORD, sections: ["orders", "products"] }, "admin:founder");
    await signIn("riya", STAFF_PASSWORD);
    await expect(requireAdmin("finance")).rejects.toThrow("REDIRECT:/admin/orders");
    await expect(requireOwner()).rejects.toThrow("REDIRECT:/admin/orders");
  });

  it("let the owner open every section and the Team page", async () => {
    const login = checkOwnerLogin("founder", "owner password here");
    if (!login) throw new Error("owner");
    cookieJar.value = (await createAdminSession(login, null)).token;
    await expect(requireAdmin("finance")).resolves.toMatchObject({ role: "owner" });
    await expect(requireOwner()).resolves.toMatchObject({ role: "owner" });
  });
});

describe("Team actions (D-155)", () => {
  async function asOwner() {
    const login = checkOwnerLogin("founder", "owner password here");
    if (!login) throw new Error("owner");
    cookieJar.value = (await createAdminSession(login, null)).token;
  }

  it("only the owner adds staff; the username must be free and not the owner's", async () => {
    await asOwner();
    const made = await createStaffAction({ username: "riya", password: STAFF_PASSWORD, sections: ["orders"] });
    expect(made.ok).toBe(true);
    expect(await createStaffAction({ username: "RIYA", password: STAFF_PASSWORD, sections: ["orders"] })).toMatchObject({ ok: false, field: "username" });
    expect(await createStaffAction({ username: "Founder", password: STAFF_PASSWORD, sections: ["orders"] })).toMatchObject({ ok: false, field: "username" });
    expect(JSON.stringify(audit.recordAudit.mock.calls)).not.toContain(STAFF_PASSWORD);

    await signIn("riya", STAFF_PASSWORD);
    await expect(createStaffAction({ username: "sam", password: STAFF_PASSWORD, sections: ["finance"] })).rejects.toThrow("REDIRECT:/admin/orders");
    await expect(updateStaffAction({ action: "sections", id: (users.docs[0] as Doc)._id, sections: ["finance"] })).rejects.toThrow("REDIRECT:/admin/orders");
    expect((users.docs[0] as Doc).sections).toEqual(["orders"]);
  });

  it("the owner changes access, turns a user off and deletes them", async () => {
    await asOwner();
    await createStaffAction({ username: "riya", password: STAFF_PASSWORD, sections: ["orders"] });
    const id = (users.docs[0] as Doc)._id;
    expect(await updateStaffAction({ action: "sections", id, sections: ["finance", "overview"] })).toEqual({ ok: true, data: null });
    expect((users.docs[0] as Doc).sections).toEqual(["overview", "finance"]);
    expect(await updateStaffAction({ action: "disable", id })).toMatchObject({ ok: true });
    expect((users.docs[0] as Doc).active).toBe(false);
    expect(await updateStaffAction({ action: "delete", id })).toMatchObject({ ok: true });
    expect(users.docs).toHaveLength(0);
    expect(await updateStaffAction({ action: "enable", id })).toMatchObject({ ok: false });
  });

  it("a staff user changes their own password and stays signed in here only", async () => {
    await createStaff({ username: "riya", password: STAFF_PASSWORD, sections: ["orders"] }, "admin:founder");
    const other = await signIn("riya", STAFF_PASSWORD);
    await signIn("riya", STAFF_PASSWORD);
    expect(await changeOwnPasswordAction({ current: "wrong one!!", next: "brand new pass", confirm: "brand new pass" })).toMatchObject({ ok: false, field: "current" });
    expect(await changeOwnPasswordAction({ current: STAFF_PASSWORD, next: "brand new pass", confirm: "brand new pass" })).toEqual({ ok: true, data: null });
    expect(await findSessionAdmin(other)).toBeNull();
    const fresh = cookieJar.set.mock.calls.at(-1)?.[1] as string;
    expect(await findSessionAdmin(fresh)).toMatchObject({ username: "riya" });
    expect(await checkAdminLogin("riya", "brand new pass")).not.toBeNull();
  });

  it("the owner can't use the staff password form", async () => {
    await asOwner();
    expect(await changeOwnPasswordAction({ current: "x", next: "brand new pass", confirm: "brand new pass" })).toMatchObject({ ok: false });
  });
});
