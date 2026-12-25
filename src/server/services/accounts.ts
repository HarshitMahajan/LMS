/** Invites, resets, student PINs and ending sessions. Every action checks who is asking and writes an audit row. */
import { STAFF_ROLES, hashToken, isNamedPublisher, newToken } from "../auth";
import { HttpError } from "../errors";
import { hashSecret, newPin } from "../passwords";
import type { Database } from "../store/repository";
import type { AccountToken, ClassRoom, Credential, UserRecord } from "../store/types";
import { newId, nowIso } from "../util";
import { audit } from "./common";

const HOUR = 3_600_000;
const LIFETIME = { invite: 7 * 24 * HOUR, reset: 24 * HOUR };
const PAGE = { invite: "/invite", reset: "/reset-password" };

export interface AccountLink { url: string; expiresAt: string }

/** Emails are stored in this form, so sign-in can look them up directly. */
export const normalizeEmail = (email: string) => email.trim().toLowerCase();

/** The one active account with this email. Two matches mean we cannot tell who it is, so nobody matches. */
export async function userByEmail(db: Database, email: string): Promise<UserRecord | undefined> {
  const matches = await db.users.list({ email: normalizeEmail(email) });
  return matches.length === 1 && matches[0].active ? matches[0] : undefined;
}

export const newCredential = (id: string, secretHash: string): Credential => ({
  id, secretHash, mustChange: false, failedAttempts: 0, lockedUntil: null, updatedAt: nowIso(),
});

/** Ends the person's sessions, except the one to keep if given. */
export async function revokeSessions(db: Database, userId: string, keepSessionId?: string): Promise<void> {
  const sessions = await db.authSessions.list({ userId });
  await Promise.all(sessions.filter((s) => s.id !== keepSessionId).map((s) => db.authSessions.delete(s.id)));
}

/**
 * Makes a single-use link and cancels the person's earlier ones. The token sits after "#", which browsers never send,
 * so it stays out of server logs and Referer headers. Callers must have authorized this already.
 */
export async function issueLink(db: Database, user: UserRecord, purpose: AccountToken["purpose"], createdBy: string | null): Promise<AccountLink> {
  const token = newToken();
  const expiresAt = new Date(Date.now() + LIFETIME[purpose]).toISOString();
  const earlier = (await db.accountTokens.list({ userId: user.id })).filter((t) => !t.usedAt);
  await Promise.all(earlier.map((t) => db.accountTokens.delete(t.id)));
  await db.accountTokens.put({ id: hashToken(token), userId: user.id, purpose, createdBy, createdAt: nowIso(), expiresAt, usedAt: null });
  return { url: `${PAGE[purpose]}#${token}`, expiresAt };
}

export const EMAIL_TAKEN = "An account with this email already exists.";
export const OPERATOR_ONLY = "This account can publish lessons for every school, so only the Keystone operator can change its role or create sign-in links for it.";
export const SAFETY_ONLY =
  "Safety staff can read restricted cases, so only the safety team at this school can add people, create their sign-in links or change their role. If nobody on the team can sign in, ask the Keystone operator for a link.";

/** Accounts that see or do more than their school admin may. The admin must not get a way to sign in as them. */
export const managedElsewhere = (user: UserRecord): "operator" | "safety_team" | null =>
  isNamedPublisher(user.id) ? "operator" : user.role === "safety" ? "safety_team" : null;

export function refuseManagedElsewhere(user: UserRecord) {
  const by = managedElsewhere(user);
  if (by) throw new HttpError(403, by === "operator" ? OPERATOR_ONLY : SAFETY_ONLY);
}

/** School admins make links for staff, safety staff for each other. */
async function staffTarget(db: Database, actor: UserRecord, userId: string): Promise<UserRecord> {
  if (actor.role !== "school_admin" && actor.role !== "safety") throw new HttpError(403, "Only a school admin can manage staff accounts.");
  const user = await db.users.get(userId);
  if (!user || user.schoolId !== actor.schoolId) throw new HttpError(404, "That person was not found.");
  if (!STAFF_ROLES.includes(user.role)) throw new HttpError(409, "Students sign in with a PIN, not a link.");
  if (actor.role === "school_admin") refuseManagedElsewhere(user);
  else if (managedElsewhere(user) !== "safety_team") throw new HttpError(403, "You can only create links for safety staff.");
  if (!user.active) throw new HttpError(409, "This account is deactivated.");
  if (!user.email) throw new HttpError(409, "Add an email address for this person first.");
  return user;
}

export async function createInvite(db: Database, actor: UserRecord, userId: string): Promise<AccountLink> {
  const user = await staffTarget(db, actor, userId);
  if (await db.credentials.get(user.id)) throw new HttpError(409, "This person already has a password. Create a reset link instead.");
  const link = await issueLink(db, user, "invite", actor.id);
  await audit(db, actor, actor.schoolId, "account.invited", "Invite link created", user.id);
  return link;
}

/** Lasts 24 hours. The old password keeps working until the link is used. */
export async function createReset(db: Database, actor: UserRecord, userId: string): Promise<AccountLink> {
  const user = await staffTarget(db, actor, userId);
  const link = await issueLink(db, user, "reset", actor.id);
  await audit(db, actor, actor.schoolId, "account.reset_created", "Password reset link created", user.id);
  return link;
}

/** Admins may act on every class in their school, teachers on the classes they teach. */
const mayManage = (actor: UserRecord, room: ClassRoom | undefined) =>
  Boolean(room && room.schoolId === actor.schoolId && (actor.role === "school_admin" || (actor.role === "teacher" && room.teacherIds.includes(actor.id))));

/** A new PIN replaces the old one, clears any lock and signs the student out everywhere. */
async function setPin(db: Database, studentId: string): Promise<string> {
  const pin = newPin();
  // This runs in the caller's transaction, so PINs use the lighter hash cost.
  await db.credentials.put(newCredential(studentId, await hashSecret(pin, "pin")));
  await revokeSessions(db, studentId);
  return pin;
}

export async function issueStudentPin(db: Database, actor: UserRecord, studentId: string): Promise<{ pin: string }> {
  const student = await db.users.get(studentId);
  if (!student || student.role !== "student" || student.schoolId !== actor.schoolId) throw new HttpError(404, "That student was not found.");
  if (actor.role !== "school_admin") {
    const enrolled = await db.enrollments.list({ studentId, endedAt: null });
    const rooms = await Promise.all(enrolled.map((e) => db.classes.get(e.classId)));
    if (!rooms.some((room) => mayManage(actor, room))) throw new HttpError(403, "You can only issue PINs for students in your classes.");
  }
  if (!student.active) throw new HttpError(409, "This account is deactivated.");
  if (!student.externalId) throw new HttpError(409, "Add a school student ID first. Students need it to sign in.");
  const pin = await setPin(db, student.id);
  await audit(db, actor, actor.schoolId, "account.pin_issued", "New student PIN", student.id);
  return { pin };
}

export async function issueClassPins(
  db: Database, actor: UserRecord, classId: string,
): Promise<{ studentId: string; name: string; externalId: string | null; pin: string }[]> {
  const room = await db.classes.get(classId);
  if (!room || room.schoolId !== actor.schoolId) throw new HttpError(404, "That class was not found.");
  if (!mayManage(actor, room)) throw new HttpError(403, "You can only issue PINs for your own classes.");
  const enrolled = await db.enrollments.list({ classId, endedAt: null });
  const people = await Promise.all([...new Set(enrolled.map((e) => e.studentId))].map((id) => db.users.get(id)));
  const students = people.filter((s): s is UserRecord => Boolean(s?.active && s.role === "student")).sort((a, b) => a.name.localeCompare(b.name));
  const issued = await Promise.all(students.map(async (s) => ({ studentId: s.id, name: s.name, externalId: s.externalId, pin: await setPin(db, s.id) })));
  await audit(db, actor, actor.schoolId, "account.pins_issued", `${room.name}: ${issued.length} new student PINs`);
  await Promise.all(issued.map((s) => audit(db, actor, actor.schoolId, "account.pin_issued", "New student PIN, with the class", s.studentId)));
  return issued;
}

/** First school setup, run from scripts/create-school.ts by someone with database access. */
export async function createSchool(db: Database, input: { school: string; timeZone: string; adminName: string; adminEmail: string }) {
  const email = normalizeEmail(input.adminEmail);
  if (!input.school.trim() || !input.adminName.trim()) throw new HttpError(400, "School and admin names are required.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "The admin email address is not valid.");
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: input.timeZone });
  } catch {
    throw new HttpError(400, `"${input.timeZone}" is not a time zone. Use a name such as America/Chicago.`);
  }
  if ((await db.users.list({ email })).length) throw new HttpError(409, "An account with that email already exists. Nothing was created.");
  const school = await db.schools.put({ id: newId("sch"), name: input.school.trim(), timeZone: input.timeZone });
  const admin = await db.users.put({
    id: newId("usr"), schoolId: school.id, name: input.adminName.trim(), role: "school_admin", email, grade: null, externalId: null, active: true, accommodations: [],
  });
  const link = await issueLink(db, admin, "invite", null);
  await audit(db, null, school.id, "school.created", school.name, admin.id);
  return { schoolId: school.id, adminId: admin.id, ...link };
}
