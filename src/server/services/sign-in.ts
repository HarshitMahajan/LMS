/** Real sign-in for staff and students, and what a signed-in person can do with their own account. */
import type { Account, LinkPreview, Me } from "@/domain/contracts";
import { STAFF_ROLES, UNKNOWN_ADDRESS, authenticate, createAuthSession, hashToken, isNamedPublisher } from "../auth";
import { emailConfigured, sendEmail } from "../email";
import { canSwitchRole } from "../demo";
import { HttpError } from "../errors";
import { checkPassword, dummyHash, hashSecret, verifySecret, type SecretKind } from "../passwords";
import { getRepository } from "../store";
import type { Database } from "../store/repository";
import type { AccountToken, AuthSession, Credential, UserRecord } from "../store/types";
import { nowIso } from "../util";
import { issueLink, newCredential, revokeSessions, userByEmail } from "./accounts";
import { audit, school, userDto } from "./common";

export interface SignedIn { token: string; me: Me }

const MINUTE = 60_000;
/** One message for every failure, including locked accounts, so it never reveals whether an account exists. */
export const REFUSED = {
  password: "That email and password did not work. Check both and try again. After several wrong tries, sign-in pauses for a while.",
  pin: "Those details did not work. Check your class code, student ID and PIN. After several wrong tries, sign-in pauses for a while. Your teacher can give you a new PIN.",
} satisfies Record<SecretKind, string>;

/* ---------- throttling ---------- */

const WINDOW = 15 * MINUTE;
/**
 * Failures allowed per window: from one address for staff, from one address on one class code for students. A whole school
 * often shares one address, so one class cannot use up the tries of the others.
 */
export const ADDRESS_LIMIT = { password: 40, pin: 100 } satisfies Record<SecretKind, number>;
/** All classes together from one address: far more than a school's typing mistakes in a quarter of an hour. */
export const PIN_ADDRESS_LIMIT = 1500;
/** Tries with class codes that do not exist. Counted apart, so made-up codes cannot use up anyone else's tries. */
export const UNKNOWN_CODE_LIMIT = 200;
/** Held in memory, so it counts per server instance. The per-account lock below is stored and is the main protection. */
const addresses = new Map<string, { count: number; resetAt: number }>();
export const resetAddressLimits = () => addresses.clear();

/** What a try counts against. `classId` is the class the code belongs to, null when no class has it. */
function limitsFor(kind: SecretKind, address: string, classId: string | null): [key: string, limit: number][] {
  // Everyone would share this bucket, so anyone could shut everyone out. The lock on the account still applies.
  if (address === UNKNOWN_ADDRESS) return [];
  if (kind === "password") return [[`password:${address}`, ADDRESS_LIMIT.password]];
  return classId ? [[`pin:${address}:${classId}`, ADDRESS_LIMIT.pin], [`pin:${address}`, PIN_ADDRESS_LIMIT]] : [[`code:${address}`, UNKNOWN_CODE_LIMIT]];
}

/** Counts the try before the secret is checked, so parallel guesses cannot slip past. The returned function gives it back after a success. */
function countTry(kind: SecretKind, limits: [key: string, limit: number][]): () => void {
  const now = Date.now();
  if (addresses.size > 10_000) for (const [key, entry] of addresses) if (entry.resetAt <= now) addresses.delete(key);
  const entries = limits.map(([key, limit]) => {
    const known = addresses.get(key);
    const entry = known && known.resetAt > now ? known : { count: 0, resetAt: now + WINDOW };
    if (entry.count >= limit) throw new HttpError(401, REFUSED[kind]);
    return { key, entry };
  });
  for (const { key, entry } of entries) {
    entry.count++;
    addresses.set(key, entry);
  }
  return () => entries.forEach(({ entry }) => entry.count--);
}

const LOCK_AFTER = 5;
/**
 * Every fifth failure in a row locks the account: 15 minutes, then 30, 60 and so on up to a cap. A success starts over.
 *
 * Student PIN, cap 24 hours, nothing forgiven. Locks of 15, 30, 60, 120, 240 and 480 minutes leave room for 7 rounds, so at most
 * 35 guesses in the first day and about 5 a day after that. A student who signs in every day resets the count, which keeps
 * an attacker at 35 to 40 guesses a day per account. There are a million PINs: 40 a day needs 34 years for an even chance on
 * one account. Trying every account of a 500-student school that way is at most 20,000 guesses a day, or one hit in about 50 days
 * of nonstop trying from many addresses. The price is that a prank can lock a classmate out
 * for a day; the teacher ends that at once with a new PIN.
 *
 * Staff password, cap 30 minutes: at most about 240 guesses a day, harmless against 12 characters that are not a common password,
 * and nobody can keep a member of staff out for long. Each quiet hour forgives five failures.
 */
const LOCK = { password: { capMinutes: 30, forgiveAfter: 60 * MINUTE }, pin: { capMinutes: 24 * 60, forgiveAfter: Infinity } } satisfies Record<SecretKind, object>;
const isLocked = (credential: Credential) => credential.lockedUntil !== null && Date.parse(credential.lockedUntil) > Date.now();

function withFailure(credential: Credential, kind: SecretKind): Credential {
  const { capMinutes, forgiveAfter } = LOCK[kind];
  const forgiven = Math.floor(Math.max(0, Date.now() - Date.parse(credential.updatedAt)) / forgiveAfter) * LOCK_AFTER;
  const failedAttempts = Math.max(0, credential.failedAttempts - forgiven) + 1;
  const next = { ...credential, failedAttempts, updatedAt: nowIso() };
  if (failedAttempts % LOCK_AFTER) return next;
  const minutes = Math.min(15 * 2 ** (failedAttempts / LOCK_AFTER - 1), capMinutes);
  return { ...next, lockedUntil: new Date(Date.now() + minutes * MINUTE).toISOString() };
}

/* ---------- sign-in ---------- */

/** An id no row has. Lets lookups for unknown accounts run the same queries as real ones. */
const NOBODY = "none";

/** Also used by the demo sign-in route. */
export async function start(db: Database, user: UserRecord, method: AuthSession["method"], previousToken: string | null): Promise<SignedIn> {
  await db.scope(user.schoolId);
  const [token, dto, home] = await Promise.all([createAuthSession(db, user, method, previousToken), userDto(db, user), school(db, user.schoolId)]);
  return { token, me: { user: dto, schoolName: home.name, demo: canSwitchRole(user, method) } };
}

/** Runs the same steps whether or not the account exists. The slow hash check happens between two short transactions. */
async function checkSecret(
  kind: SecretKind, secret: string, address: string, previousToken: string | null, find: (db: Database) => Promise<{ user?: UserRecord; classId?: string }>,
): Promise<SignedIn> {
  const repository = getRepository();
  const { id, schoolId, classId, secretHash } = await repository.transaction(async (db) => {
    const found = await find(db);
    const userId = found.user?.id ?? NOBODY;
    return { id: userId, schoolId: found.user?.schoolId, classId: found.classId, secretHash: (await db.credentials.get(userId))?.secretHash };
  });
  const giveBack = countTry(kind, limitsFor(kind, address, classId ?? null));
  const matches = await verifySecret(secret, secretHash ?? dummyHash(kind));

  // A refusal is returned, not thrown, because throwing would undo the failure count.
  const signedIn = await repository.transaction(async (db) => {
    if (schoolId) await db.scope(schoolId);
    // Everything `start` needs is asked for here too, so a sign-in costs no further reads.
    const [user, credential] = await Promise.all([
      db.users.get(id), db.credentials.get(id), db.authSessions.list({ userId: id }), db.schools.get(schoolId ?? NOBODY),
      ...(classId ? [db.enrollments.list({ studentId: id, endedAt: null }), db.classes.get(classId)] : [db.classes.list({ schoolId: schoolId ?? NOBODY })]),
    ]);
    const usable = user?.active && credential && credential.secretHash === secretHash && !isLocked(credential);
    if (usable && matches) {
      if (credential.failedAttempts) await db.credentials.put({ ...credential, failedAttempts: 0, lockedUntil: null });
      const started = await start(db, user, kind === "pin" ? "student_pin" : "password", previousToken);
      // A PIN is known to whoever issued it, so its use has to be visible next to its issue.
      if (kind === "pin") await audit(db, user, user.schoolId, "account.pin_sign_in", "Signed in with a PIN", user.id);
      return started;
    }
    // Every refusal costs one write, so timing does not show which accounts exist.
    if (usable) await db.credentials.put(withFailure(credential, kind));
    else await db.credentials.delete(NOBODY);
    return null;
  });
  if (!signedIn) throw new HttpError(401, REFUSED[kind]);
  giveBack();
  return signedIn;
}

export function signInStaff(body: { email: string; password: string }, address: string, previousToken: string | null): Promise<SignedIn> {
  return checkSecret("password", body.password, address, previousToken, async (db) => {
    const user = await userByEmail(db, body.email);
    return user && STAFF_ROLES.includes(user.role) ? { user } : {};
  });
}

export function signInStudent(body: { classCode: string; studentId: string; pin: string }, address: string, previousToken: string | null): Promise<SignedIn> {
  return checkSecret("pin", body.pin.trim(), address, previousToken, async (db) => {
    // School student ids repeat across schools; the class decides which one is meant.
    const [[room], namesakes] = await Promise.all([
      db.classes.list({ joinCode: body.classCode.toUpperCase().replace(/[\s-]/g, "") || NOBODY }), db.users.list({ externalId: body.studentId.trim() || NOBODY }),
    ]);
    const student = namesakes.find((user) => user.schoolId === room?.schoolId);
    // checkSecret reads the credential next, so it travels with the enrollment.
    const [[enrollment]] = await Promise.all([
      db.enrollments.list({ classId: room?.id ?? NOBODY, studentId: student?.id ?? NOBODY, endedAt: null }), db.credentials.get(student?.id ?? NOBODY),
    ]);
    return enrollment && student?.active && !room.archivedAt && student.role === "student" ? { user: student, classId: room.id } : { classId: room?.id };
  });
}

/** Google already proved who owns the address. Only an existing active account can match; none is ever created. */
export function signInGoogle(email: string, previousToken: string | null): Promise<SignedIn | null> {
  return getRepository().transaction(async (db) => {
    const user = await userByEmail(db, email);
    return user ? start(db, user, "google", previousToken) : null;
  });
}

/* ---------- invite and reset links ---------- */

type Purpose = AccountToken["purpose"];

async function openLink(db: Database, token: string, purpose: Purpose) {
  const link = await db.accountTokens.get(hashToken(token));
  const user = link ? await db.users.get(link.userId) : undefined;
  if (user) await db.scope(user.schoolId);
  if (!link || link.purpose !== purpose || link.usedAt || Date.parse(link.expiresAt) <= Date.now() || !user?.active || !STAFF_ROLES.includes(user.role)) {
    throw new HttpError(404, "This link has expired or was already used. Ask your school for a new one.");
  }
  // A link a school admin made before this account was named a publisher must not open it now.
  if (isNamedPublisher(user.id) && link.createdBy && link.createdBy !== user.id) throw new HttpError(404, "This link can no longer be used. Ask the Keystone operator for a new one.");
  return { link, user };
}

export const previewLink = (token: string, purpose: Purpose): Promise<LinkPreview> =>
  getRepository().transaction(async (db) => {
    const { user } = await openLink(db, token, purpose);
    return { name: user.name, email: user.email ?? "", schoolName: (await school(db, user.schoolId)).name };
  });

/** Sets the password, uses up the link, ends every other session and signs the person in. */
export async function acceptLink(token: string, purpose: Purpose, password: string, previousToken: string | null): Promise<SignedIn> {
  const repository = getRepository();
  const { user: person } = await repository.transaction((db) => openLink(db, token, purpose));
  checkPassword(password, person);
  const secretHash = await hashSecret(password, "password");
  return repository.transaction(async (db) => {
    const { link, user } = await openLink(db, token, purpose);
    await Promise.all([
      db.accountTokens.put({ ...link, usedAt: nowIso() }),
      db.credentials.put(newCredential(user.id, secretHash)),
      revokeSessions(db, user.id),
    ]);
    await audit(db, user, user.schoolId, purpose === "invite" ? "account.invite_accepted" : "account.password_reset", "Password set from a link", user.id);
    return start(db, user, "password", previousToken);
  });
}

/** Emailed links need a fixed APP_URL. Building them from the request would let a forged Host header redirect them. */
export const canEmailResets = () => emailConfigured() && Boolean(process.env.APP_URL);

const RESEND_AFTER = 10 * MINUTE;

/** Emails a reset link if the address belongs to a staff member with a password. The caller answers the same either way. */
export async function emailReset(email: string): Promise<void> {
  const link = await getRepository().transaction(async (db) => {
    const user = await userByEmail(db, email);
    if (user) await db.scope(user.schoolId);
    if (!user?.email || !STAFF_ROLES.includes(user.role) || !(await db.credentials.get(user.id))) return null;
    const recent = (await db.accountTokens.list({ userId: user.id })).some((t) => t.createdBy === user.id && Date.parse(t.createdAt) > Date.now() - RESEND_AFTER);
    if (recent) return null;
    const { url } = await issueLink(db, user, "reset", user.id);
    await audit(db, user, user.schoolId, "account.reset_requested", "Password reset email requested", user.id);
    return { to: user.email, url: new URL(url, process.env.APP_URL).toString() };
  });
  if (!link) return;
  await sendEmail({
    to: link.to, subject: "Reset your Keystone password", idempotencyKey: `reset-${hashToken(link.url)}`,
    text: `Someone asked to reset the password for this Keystone account.\n\nSet a new password (the link works once, for 24 hours):\n${link.url}\n\nIf this was not you, ignore this email. Your password has not changed.`,
  });
}

/* ---------- own account ---------- */

export const account = (token: string | null): Promise<Account> =>
  getRepository().transaction(async (db) => {
    const user = await authenticate(db, token);
    await db.scope(user.schoolId);
    if (user.role === "student") {
      const enrolled = await db.enrollments.list({ studentId: user.id, endedAt: null });
      const rooms = await Promise.all(enrolled.map((e) => db.classes.get(e.classId)));
      return { kind: "student", name: user.name, classes: rooms.flatMap((room) => (room ? [room.name] : [])) };
    }
    const [home, credential] = await Promise.all([school(db, user.schoolId), db.credentials.get(user.id)]);
    return { kind: "staff", name: user.name, email: user.email, role: user.role, schoolName: home.name, hasPassword: Boolean(credential) };
  });

/** Wrong guesses here count toward the same account lock as sign-in. */
export async function changePassword(token: string | null, current: string, next: string): Promise<void> {
  const repository = getRepository();
  const { user, secretHash } = await repository.transaction(async (db) => {
    const person = await authenticate(db, token, STAFF_ROLES);
    await db.scope(person.schoolId);
    const credential = await db.credentials.get(person.id);
    if (!credential) throw new HttpError(409, "This account has no password yet. Ask your school admin for a link to set one.");
    return { user: person, secretHash: credential.secretHash };
  });
  checkPassword(next, user);
  if (next === current) throw new HttpError(400, "Choose a password that is different from the current one.");
  const matches = await verifySecret(current, secretHash);
  const nextHash = matches ? await hashSecret(next, "password") : "";

  const refusal = await repository.transaction(async (db) => {
    await db.scope((await authenticate(db, token, STAFF_ROLES)).schoolId);
    const credential = await db.credentials.get(user.id);
    if (!credential || credential.secretHash !== secretHash) return new HttpError(409, "Your password was changed somewhere else. Sign in again.");
    if (isLocked(credential)) return new HttpError(409, "Too many wrong tries. Wait a while, then try again.");
    if (!matches) {
      await db.credentials.put(withFailure(credential, "password"));
      return new HttpError(400, "Your current password is not right.");
    }
    await db.credentials.put(newCredential(user.id, nextHash));
    await revokeSessions(db, user.id, hashToken(token!));
    await audit(db, user, user.schoolId, "account.password_changed", "Password changed, other sessions ended", user.id);
    return null;
  });
  if (refusal) throw refusal;
}

export const signOut = (token: string) => getRepository().transaction((db) => db.authSessions.delete(hashToken(token)));

export const signOutEverywhere = (token: string | null) =>
  getRepository().transaction(async (db) => {
    const user = await authenticate(db, token, STAFF_ROLES);
    await db.scope(user.schoolId);
    await revokeSessions(db, user.id);
    await audit(db, user, user.schoolId, "account.signed_out_everywhere", "All sessions ended", user.id);
  });
