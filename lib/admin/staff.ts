import "server-only";

import { randomBytes, randomUUID } from "node:crypto";

import { MongoServerError } from "mongodb";

import { cleanSections, type AdminSection } from "@/lib/admin/permissions";
import { burnPasswordCheck, hashPassword, verifyPassword } from "@/lib/admin/passwords";
import { collections } from "@/lib/db/collections";

// Staff admin users (D-155). Only the owner manages them (lib/admin/staff-actions.ts checks
// requireOwner() first); sign-in and session checks read them from lib/admin/accounts.ts. Password
// hashes never leave this file.

export type StaffRow = { id: string; username: string; sections: AdminSection[]; active: boolean; createdAt: Date; lastSignInAt: Date | null };

export const staffAdminId = (id: string) => `staff:${id}`;
const newSessionVersion = () => randomBytes(16).toString("hex");
const usernameKey = (username: string) => username.trim().toLowerCase();

const toRow = (doc: { _id: string; username: string; sections: AdminSection[]; active: boolean; createdAt: Date; lastSignInAt: Date | null }): StaffRow => ({
  id: doc._id,
  username: doc.username,
  sections: cleanSections(doc.sections),
  active: doc.active,
  createdAt: doc.createdAt,
  lastSignInAt: doc.lastSignInAt,
});

/** Every staff user, newest first (no password hashes). */
export async function listStaff(): Promise<StaffRow[]> {
  const { adminUsers } = await collections();
  const docs = await adminUsers.find({}, { projection: { passwordHash: 0, sessionVersion: 0 } }).sort({ createdAt: -1 }).limit(200).toArray();
  return docs.map(toRow);
}

/** Ends every session of one staff user. */
async function endSessions(id: string): Promise<void> {
  const { adminSessions } = await collections();
  await adminSessions.deleteMany({ adminId: staffAdminId(id) });
}

/** Makes a staff user; "taken" when the username is used (the unique index decides). */
export async function createStaff(input: { username: string; password: string; sections: AdminSection[] }, createdBy: string, now: Date = new Date()): Promise<StaffRow | "taken"> {
  const { adminUsers } = await collections();
  const doc = {
    _id: randomUUID(),
    username: input.username.trim(),
    usernameKey: usernameKey(input.username),
    passwordHash: await hashPassword(input.password),
    sections: cleanSections(input.sections),
    active: true,
    sessionVersion: newSessionVersion(),
    createdBy,
    createdAt: now,
    updatedAt: now,
    lastSignInAt: null,
  };
  try {
    await adminUsers.insertOne(doc);
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) return "taken";
    throw error;
  }
  return toRow(doc);
}

/** Changes which sections a staff user may open; applies on their next page load. False when not found. */
export async function setStaffSections(id: string, sections: AdminSection[], now: Date = new Date()): Promise<boolean> {
  const { adminUsers } = await collections();
  const result = await adminUsers.updateOne({ _id: id }, { $set: { sections: cleanSections(sections), updatedAt: now } });
  return result.matchedCount === 1;
}

/** Turns a staff user on or off. Turning off signs them out everywhere. False when not found. */
export async function setStaffActive(id: string, active: boolean, now: Date = new Date()): Promise<boolean> {
  const { adminUsers } = await collections();
  const result = await adminUsers.updateOne({ _id: id }, { $set: { active, sessionVersion: newSessionVersion(), updatedAt: now } });
  if (result.matchedCount !== 1) return false;
  await endSessions(id);
  return true;
}

/** Sets a new password and signs the user out everywhere. Returns the new session version, or null when not found. */
export async function setStaffPassword(id: string, password: string, now: Date = new Date()): Promise<string | null> {
  const { adminUsers } = await collections();
  const sessionVersion = newSessionVersion();
  const result = await adminUsers.updateOne({ _id: id }, { $set: { passwordHash: await hashPassword(password), sessionVersion, updatedAt: now } });
  if (result.matchedCount !== 1) return null;
  await endSessions(id);
  return sessionVersion;
}

/** Deletes a staff user and their sessions. False when not found. */
export async function deleteStaff(id: string): Promise<boolean> {
  const { adminUsers } = await collections();
  const result = await adminUsers.deleteOne({ _id: id });
  if (result.deletedCount !== 1) return false;
  await endSessions(id);
  return true;
}

export type StaffLogin = { id: string; username: string; sessionVersion: string };

/** The active staff user with this username and password, or null (same time either way). */
export async function checkStaffLogin(username: string, password: string, now: Date = new Date()): Promise<StaffLogin | null> {
  const { adminUsers } = await collections();
  const doc = await adminUsers.findOne({ usernameKey: usernameKey(username) }, { projection: { username: 1, passwordHash: 1, active: 1, sessionVersion: 1 } });
  if (!doc) {
    await burnPasswordCheck(password);
    return null;
  }
  const passwordOk = await verifyPassword(password, doc.passwordHash);
  if (!passwordOk || !doc.active) return null;
  await adminUsers.updateOne({ _id: doc._id }, { $set: { lastSignInAt: now } });
  return { id: doc._id, username: doc.username, sessionVersion: doc.sessionVersion };
}

/** A live staff user for a session made with `sessionVersion`, or null (turned off, deleted, new password). */
export async function staffForSession(id: string, sessionVersion: string): Promise<{ id: string; username: string; sections: AdminSection[] } | null> {
  const { adminUsers } = await collections();
  const doc = await adminUsers.findOne({ _id: id }, { projection: { username: 1, sections: 1, active: 1, sessionVersion: 1 } });
  if (!doc || !doc.active || doc.sessionVersion !== sessionVersion) return null;
  return { id: doc._id, username: doc.username, sections: cleanSections(doc.sections) };
}

/**
 * A staff user changes their own password, after giving the current one. Every session ends (this
 * one too); the caller starts a new one with the returned session version.
 */
export async function changeOwnStaffPassword(id: string, current: string, next: string): Promise<{ sessionVersion: string } | "wrong" | "missing"> {
  const { adminUsers } = await collections();
  const doc = await adminUsers.findOne({ _id: id, active: true }, { projection: { passwordHash: 1 } });
  if (!doc) return "missing";
  if (!(await verifyPassword(current, doc.passwordHash))) return "wrong";
  const sessionVersion = await setStaffPassword(id, next);
  return sessionVersion ? { sessionVersion } : "missing";
}
