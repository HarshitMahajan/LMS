/**
 * Who may read restricted cases. A school admin sets up the first safety account; from then on the team manages itself, so an
 * admin never holds a way to sign in as safety staff. Someone with database access can help with `npm run staff:link`.
 */
import type { z } from "zod";
import type { AuditEvent, SafetyTeam, safetyColleagueBody } from "@/domain/contracts";
import { isNamedPublisher } from "../auth";
import { HttpError } from "../errors";
import type { Database } from "../store/repository";
import type { UserRecord } from "../store/types";
import { newId } from "../util";
import { EMAIL_TAKEN, OPERATOR_ONLY, SAFETY_ONLY, type AccountLink, createInvite, createReset, issueLink, normalizeEmail, revokeSessions } from "./accounts";
import { audit } from "./common";

export type TeamLink = AccountLink & { purpose: "invite" | "reset"; name: string; email: string };

/** True once the school has had a safety account, active or not, or has a case for one to read. */
async function hasHadSafety(db: Database, schoolId: string): Promise<boolean> {
  const [people, cases, changes] = await Promise.all([
    db.users.list({ schoolId, role: "safety" }), db.safetyCases.list({ schoolId }), db.audit.list({ schoolId, action: "user.role_changed" }),
  ]);
  // Roles could once be changed freely, so an earlier safety account may be a teacher today.
  return people.length > 0 || cases.length > 0 || changes.some((e) => /\bsafety\b/.test(e.target));
}

export async function requireFirstSafetyAccount(db: Database, actor: UserRecord) {
  if (await hasHadSafety(db, actor.schoolId)) throw new HttpError(403, SAFETY_ONLY);
}

export async function safetyTeam(db: Database, actor: UserRecord): Promise<SafetyTeam> {
  const users = (await db.users.list({ schoolId: actor.schoolId })).sort((a, b) => a.name.localeCompare(b.name));
  const members = users.filter((u) => u.role === "safety");
  const credentials = await Promise.all(members.map((u) => db.credentials.get(u.id)));
  return {
    members: members.map((u, i) => ({ id: u.id, name: u.name, email: u.email ?? "", active: u.active, hasPassword: Boolean(credentials[i]) })),
    candidates: users.filter((u) => u.active && u.email && (u.role === "teacher" || u.role === "curriculum") && !isNamedPublisher(u.id))
      .map((u) => ({ id: u.id, name: u.name, role: u.role })),
  };
}

export async function addColleague(db: Database, actor: UserRecord, body: z.infer<typeof safetyColleagueBody>): Promise<TeamLink> {
  if ((await db.users.list({ email: body.email })).length) throw new HttpError(409, EMAIL_TAKEN);
  const person: UserRecord = {
    id: newId("usr"), schoolId: actor.schoolId, name: body.name, role: "safety", email: body.email, grade: null, externalId: null, active: true, accommodations: [],
  };
  await db.users.put(person);
  await audit(db, actor, actor.schoolId, "safety_team.member_added", "New safety account", person.id);
  return { ...(await createInvite(db, actor, person.id)), purpose: "invite", name: person.name, email: body.email };
}

/** Everything that could already open this account is thrown away first: an admin may have made its password or a link. */
async function makeSafety(db: Database, actor: UserRecord | null, person: UserRecord): Promise<TeamLink> {
  if (person.role === "student") throw new HttpError(409, "A student account cannot become a staff account.");
  if (person.role === "school_admin") throw new HttpError(409, "A school admin cannot also be safety staff. Add a separate account.");
  if (!person.email) throw new HttpError(409, "This person has no email address.");
  const rooms = (await db.classes.list({ schoolId: person.schoolId })).filter((c) => c.teacherIds.includes(person.id));
  const next: UserRecord = { ...person, role: "safety", active: true };
  await Promise.all([
    db.users.put(next), db.credentials.delete(person.id), revokeSessions(db, person.id),
    ...rooms.map((c) => db.classes.put({ ...c, teacherIds: c.teacherIds.filter((id) => id !== person.id), version: c.version + 1 })),
    ...rooms.map((c) => audit(db, actor, person.schoolId, "class.teacher_removed", c.name, person.id)),
  ]);
  const link = await issueLink(db, next, "invite", actor?.id ?? null);
  await audit(db, actor, person.schoolId, "safety_team.member_added", person.role === "safety" ? "Safety account reactivated" : `Safety role given to a ${person.role} account`, person.id);
  return { ...link, purpose: "invite", name: person.name, email: person.email };
}

async function colleague(db: Database, actor: UserRecord, userId: string): Promise<UserRecord> {
  const person = await db.users.get(userId);
  if (!person || person.schoolId !== actor.schoolId || person.role === "student") throw new HttpError(404, "That person was not found.");
  return person;
}

export async function grantSafety(db: Database, actor: UserRecord, userId: string): Promise<TeamLink> {
  const person = await colleague(db, actor, userId);
  if (person.role === "safety" && person.active) throw new HttpError(409, "This person is already on the safety team.");
  if (person.role !== "safety" && !person.active) throw new HttpError(409, "This account is deactivated.");
  if (isNamedPublisher(person.id)) throw new HttpError(403, OPERATOR_ONLY);
  return makeSafety(db, actor, person);
}

export async function colleagueLink(db: Database, actor: UserRecord, userId: string): Promise<TeamLink> {
  const person = await colleague(db, actor, userId);
  if (person.role !== "safety") throw new HttpError(403, "You can only create links for safety staff.");
  const purpose = (await db.credentials.get(userId)) ? "reset" : "invite";
  const link = await (purpose === "invite" ? createInvite : createReset)(db, actor, userId);
  await audit(db, actor, actor.schoolId, "safety_team.link_created", purpose === "invite" ? "New invite link" : "Password reset link", userId);
  return { ...link, purpose, name: person.name, email: person.email! };
}

const LOG_ROWS = 100;

/** Everything recorded about cases, alerts, contacts and the team, newest first. Admins do not see the rows about cases. */
export async function safetyLog(db: Database, actor: UserRecord): Promise<AuditEvent[]> {
  const [rows, users] = await Promise.all([db.audit.list({ schoolId: actor.schoolId }), db.users.list({ schoolId: actor.schoolId })]);
  const people = new Map(users.map((u) => [u.id, u]));
  const name = (id: string) => people.get(id)?.name ?? "Removed account";
  return rows.filter((e) => /^safety(_team|_contact)?\./.test(e.action) || (/^account\.(password_|invite_)/.test(e.action) && people.get(e.targetUserId ?? "")?.role === "safety"))
    .sort((a, b) => b.at.localeCompare(a.at)).slice(0, LOG_ROWS)
    .map((e) => ({ id: e.id, at: e.at, actor: e.actorId ? name(e.actorId) : "System", action: e.action, target: e.targetUserId ? `${e.target} (${name(e.targetUserId)})` : e.target }));
}

/** For scripts/staff-link.ts, run by someone with database access. The only way back in when nobody at the school can help. */
export async function operatorLink(db: Database, input: { email: string; makeSafety?: boolean }): Promise<TeamLink & { schoolId: string }> {
  const matches = await db.users.list({ email: normalizeEmail(input.email) });
  if (matches.length !== 1) throw new HttpError(404, matches.length ? "More than one account has that email address." : "No account has that email address.");
  const [person] = matches;
  await db.scope(person.schoolId);
  if (person.role === "student") throw new HttpError(409, "Students sign in with a PIN, not a link.");
  if (input.makeSafety && !(person.role === "safety" && person.active)) {
    const link = await makeSafety(db, null, person);
    await audit(db, null, person.schoolId, "account.operator_link", "The Keystone operator gave the safety role and created an invite link", person.id);
    return { ...link, schoolId: person.schoolId };
  }
  if (!person.active) throw new HttpError(409, "This account is deactivated.");
  const purpose = (await db.credentials.get(person.id)) ? "reset" : "invite";
  const link = await issueLink(db, person, purpose, null);
  const what = `The Keystone operator created ${purpose === "invite" ? "an invite" : "a password reset"} link`;
  await audit(db, null, person.schoolId, "account.operator_link", what, person.id);
  if (person.role === "safety") await audit(db, null, person.schoolId, "safety_team.link_created", what, person.id);
  return { ...link, purpose, name: person.name, email: person.email!, schoolId: person.schoolId };
}
