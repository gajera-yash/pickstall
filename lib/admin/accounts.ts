import "server-only";

import { createHash } from "node:crypto";

import { connection } from "next/server";

import { ADMIN_SECTIONS, type AdminUser } from "@/lib/admin/permissions";
import { burnPasswordCheck } from "@/lib/admin/passwords";
import { ADMIN_SESSION_HOURS, isSessionToken, newSessionToken, safeEqual, sessionTokenHash } from "@/lib/admin/session";
import { checkStaffLogin, staffAdminId, staffForSession } from "@/lib/admin/staff";
import { collections } from "@/lib/db/collections";
import { serverEnv } from "@/lib/env.server";

// Platform admin sign-in (D-109, roles D-155). The owner's username and password come from the
// server environment (ADMIN_USERNAME, ADMIN_PASSWORD, set in Vercel); staff users live in MongoDB
// (`adminUsers`, lib/admin/staff.ts). Sessions are stored in MongoDB (`adminSessions`). Each session
// remembers what it was made with: for the owner a fingerprint of the env credentials (changing
// them signs the owner out), for staff their session version (a new password, turning the user off
// or deleting them signs them out).

/** A successful sign-in, before its session exists. */
export type AdminLogin = { adminId: string; username: string; credentials: string };

const OWNER_PREFIX = "admin:";
const STAFF_PREFIX = "staff:";

/** True when admin sign-in is set up on this server (the owner's env credentials exist). */
export function adminLoginConfigured(): boolean {
  return Boolean(serverEnv.ADMIN_USERNAME && serverEnv.ADMIN_PASSWORD);
}

/** A short, one-way fingerprint of the owner's current credentials (never the password itself). */
function credentialsFingerprint(): string {
  return createHash("sha256").update(`${serverEnv.ADMIN_USERNAME}\u0000${serverEnv.ADMIN_PASSWORD}`).digest("hex").slice(0, 32);
}

const digest = (value: string) => createHash("sha256").update(value).digest("hex");

/** The owner's username, when sign-in is set up. */
export function ownerUsername(): string | null {
  return adminLoginConfigured() ? (serverEnv.ADMIN_USERNAME as string) : null;
}

/**
 * The owner, when the username (case-insensitive) and password match the environment. Both are
 * compared in constant time, through their SHA-256, so length and timing reveal nothing.
 */
export function checkOwnerLogin(username: string, password: string): AdminLogin | null {
  if (!adminLoginConfigured()) return null;
  const configured = serverEnv.ADMIN_USERNAME as string;
  const userOk = safeEqual(digest(username.trim().toLowerCase()), digest(configured.trim().toLowerCase()));
  const passwordOk = safeEqual(digest(password), digest(serverEnv.ADMIN_PASSWORD as string));
  return userOk && passwordOk ? { adminId: `${OWNER_PREFIX}${configured}`, username: configured, credentials: credentialsFingerprint() } : null;
}

/** The owner or an active staff user with this username and password, or null. */
export async function checkAdminLogin(username: string, password: string): Promise<AdminLogin | null> {
  if (!adminLoginConfigured()) return null;
  const owner = checkOwnerLogin(username, password);
  if (owner) return owner;
  // The owner's username is never a staff login, even if a staff user somehow has it.
  if (username.trim().toLowerCase() === (serverEnv.ADMIN_USERNAME as string).trim().toLowerCase()) {
    await burnPasswordCheck(password); // same time as a staff check, so the owner's name doesn't stand out
    return null;
  }
  const staff = await checkStaffLogin(username, password);
  return staff ? { adminId: staffAdminId(staff.id), username: staff.username, credentials: staff.sessionVersion } : null;
}

/** Starts a session and returns the cookie token (the database keeps its hash). */
export async function createAdminSession(login: Pick<AdminLogin, "adminId" | "credentials">, ipHash: string | null, now: Date = new Date()): Promise<{ token: string; expiresAt: Date }> {
  const { adminSessions } = await collections();
  const token = newSessionToken();
  const expiresAt = new Date(now.getTime() + ADMIN_SESSION_HOURS * 60 * 60 * 1000);
  await adminSessions.insertOne({ _id: sessionTokenHash(token), adminId: login.adminId, credentials: login.credentials, ipHash, createdAt: now, expiresAt });
  return { token, expiresAt };
}

/** The admin of a live session that is still valid, with their role and sections, or null. */
export async function findSessionAdmin(token: string | undefined, at?: Date): Promise<AdminUser | null> {
  if (!adminLoginConfigured() || !isSessionToken(token)) return null;
  await connection(); // request data: the current time is read per request, never prerendered
  const now = at ?? new Date();
  const { adminSessions } = await collections();
  const session = await adminSessions.findOne({ _id: sessionTokenHash(token), expiresAt: { $gt: now } }, { projection: { adminId: 1, credentials: 1 } });
  if (!session) return null;

  if (session.adminId.startsWith(STAFF_PREFIX)) {
    const staff = await staffForSession(session.adminId.slice(STAFF_PREFIX.length), session.credentials);
    return staff ? { id: session.adminId, username: staff.username, role: "staff", sections: staff.sections } : null;
  }
  if (session.credentials !== credentialsFingerprint()) return null;
  const username = serverEnv.ADMIN_USERNAME as string;
  return session.adminId === `${OWNER_PREFIX}${username}` ? { id: session.adminId, username, role: "owner", sections: ADMIN_SECTIONS } : null;
}

/** Ends one session (sign out). */
export async function deleteAdminSession(token: string | undefined): Promise<void> {
  if (!isSessionToken(token)) return;
  const { adminSessions } = await collections();
  await adminSessions.deleteOne({ _id: sessionTokenHash(token) });
}
