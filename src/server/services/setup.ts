/** Setting a school up from empty: checklist, classes, staff, students, safety contacts and authorizations. School-scoped. */
import { createHash, randomInt } from "node:crypto";
import type { z } from "zod";
import {
  ACCOMMODATIONS, type AccessLink, type AdminClass, type AuthorizationDto, type SchoolSettings, type Setup, type SignInCards, type StaffRole, type User,
  type authorizationBody, type classBody, type safetyContactBody, type schoolBody, type staffBody,
} from "@/domain/contracts";
import { emailConfigured, sendEmail } from "../email";
import { HttpError } from "../errors";
import { logError } from "../log";
import type { Database } from "../store/repository";
import type { Authorization, ClassRoom, UserRecord } from "../store/types";
import { localDate, newId, nowIso } from "../util";
import { EMAIL_TAKEN, SAFETY_ONLY, createInvite, createReset, issueClassPins, issueLink, issueStudentPin, refuseManagedElsewhere, revokeSessions } from "./accounts";
import { bumpClasses, classFor, findPerson, guardAdmin, moveStudents, schoolRoster } from "./admin";
import { audit, bumpClass, school, userDto } from "./common";
import { requireFirstSafetyAccount } from "./safety-team";
import { requireClass } from "./teacher";

/* ---------- checklist ---------- */

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export async function setupChecklist(db: Database, actor: UserRecord): Promise<Setup> {
  const [home, classes, contacts, agreements] = await Promise.all([
    school(db, actor.schoolId), adminClasses(db, actor), db.safetyContacts.list({ schoolId: actor.schoolId, active: true }),
    db.authorizations.list({ schoolId: actor.schoolId, kind: "school_agreement" }),
  ]);
  const rooms = classes.filter((c) => !c.archivedAt);
  const agreed = agreements.some((a) => authorizationStatus(a, home.timeZone) === "active");
  const unstaffed = rooms.filter((c) => !c.teachers.some((t) => t.active)).length;
  const empty = rooms.filter((c) => !c.students).length;
  const students = rooms.reduce((sum, c) => sum + c.students, 0);
  const noPin = rooms.reduce((sum, c) => sum + c.students - c.studentsWithPin, 0);
  const items: Setup["items"] = [
    {
      id: "agreement", label: "Record the school agreement", href: "/admin/settings#authorizations", done: agreed,
      detail: agreed ? "An agreement is in force." : "Who signed it, when, and where the document is kept.",
    },
    {
      id: "class", label: "Create the first class", href: "/admin/classes", done: rooms.length > 0,
      detail: rooms.length ? `${count(rooms.length, "class", "classes")} in use.` : "Name, grade and period.",
    },
    {
      id: "teacher", label: "Assign a teacher to every class", href: rooms.length ? "/admin/classes" : "/admin/people", done: rooms.length > 0 && !unstaffed,
      detail: !rooms.length ? "Add teachers on the People page, then choose them for a class."
        : unstaffed ? `${count(unstaffed, "class has", "classes have")} no active teacher.` : "Every class has a teacher.",
    },
    {
      id: "roster", label: "Import student rosters", href: "/admin/rosters", done: rooms.length > 0 && !empty,
      detail: !rooms.length ? "Create a class first." : empty ? `${count(empty, "class has", "classes have")} no students.` : `${count(students, "student")} enrolled.`,
    },
    {
      id: "safety_contact", label: "Add a safety contact", href: "/admin/settings#safety-contacts", done: contacts.length > 0,
      detail: contacts.length ? `${count(contacts.length, "adult")} on the list.` : "The adult who is alerted when a student may be at risk.",
    },
    {
      id: "pins", label: "Give students their PINs", href: "/admin/classes", done: students > 0 && !noPin,
      detail: !students ? "Import a roster first."
        : noPin ? `${count(noPin, "student has", "students have")} no PIN. Print sign-in cards for the class.` : "Every student has a PIN.",
    },
  ];
  return { complete: items.every((i) => i.done), items };
}

/* ---------- classes ---------- */

export async function adminClasses(db: Database, actor: UserRecord): Promise<AdminClass[]> {
  const [{ users, classes, enrollments }, credentials] = await Promise.all([schoolRoster(db, actor.schoolId), db.credentials.list()]);
  const people = new Map(users.map((u) => [u.id, u]));
  const withPin = new Set(credentials.map((c) => c.id));
  return classes.map((room): AdminClass => {
    const students = enrollments.filter((e) => e.classId === room.id && people.get(e.studentId)?.active).map((e) => e.studentId);
    return {
      id: room.id, name: room.name, grade: room.grade, period: room.period, joinCode: room.joinCode, archivedAt: room.archivedAt,
      students: students.length, studentsWithPin: students.filter((id) => withPin.has(id)).length,
      teachers: room.teacherIds.flatMap((id) => people.get(id) ?? []).map((t) => ({ id: t.id, name: t.name, active: t.active && t.role === "teacher" })),
    };
  }).sort((a, b) => Number(Boolean(a.archivedAt)) - Number(Boolean(b.archivedAt)) || a.name.localeCompare(b.name));
}

const adminClass = async (db: Database, actor: UserRecord, id: string) => (await adminClasses(db, actor)).find((c) => c.id === id)!;

/** No vowels, so no words, and nothing that is easily misread: 0/O, 1/I/L. */
const CODE_ALPHABET = "BCDFGHJKMNPQRSTVWXZ23456789";
async function newJoinCode(db: Database): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
    if (!(await db.classes.list({ joinCode: code })).length) return code;
  }
  throw new HttpError(409, "A join code could not be created. Try again.");
}

async function checkTeachers(db: Database, actor: UserRecord, ids: string[]): Promise<string[]> {
  const unique = [...new Set(ids)];
  const teachers = await Promise.all(unique.map((id) => db.users.get(id)));
  if (teachers.some((t) => !t || t.schoolId !== actor.schoolId || t.role !== "teacher" || !t.active)) {
    throw new HttpError(400, "Choose active teachers from your school.");
  }
  return unique;
}

/** One row per teacher, so the log still shows who had access to a class and when. */
const auditTeachers = (db: Database, actor: UserRecord, name: string, before: string[], after: string[]) => Promise.all([
  ...after.filter((id) => !before.includes(id)).map((id) => audit(db, actor, actor.schoolId, "class.teacher_added", name, id)),
  ...before.filter((id) => !after.includes(id)).map((id) => audit(db, actor, actor.schoolId, "class.teacher_removed", name, id)),
]);

export async function createClass(db: Database, actor: UserRecord, body: z.infer<typeof classBody>): Promise<AdminClass> {
  const [teacherIds, joinCode] = await Promise.all([checkTeachers(db, actor, body.teacherIds), newJoinCode(db)]);
  const room: ClassRoom = { ...body, id: newId("cls"), schoolId: actor.schoolId, teacherIds, version: 1, joinCode, archivedAt: null };
  await db.classes.put(room);
  await audit(db, actor, actor.schoolId, "class.created", room.name);
  await auditTeachers(db, actor, room.name, [], teacherIds);
  return adminClass(db, actor, room.id);
}

export async function updateClass(db: Database, actor: UserRecord, id: string, body: z.infer<typeof classBody>): Promise<AdminClass> {
  const room = await classFor(db, actor, id);
  const teacherIds = await checkTeachers(db, actor, body.teacherIds);
  await db.classes.put({ ...room, ...body, teacherIds, version: room.version + 1 });
  await audit(db, actor, actor.schoolId, "class.updated", body.name);
  await auditTeachers(db, actor, body.name, room.teacherIds, teacherIds);
  return adminClass(db, actor, id);
}

/** Ends every enrollment and teacher assignment, so existing access checks refuse the class. Learning records keep pointing to it. */
export async function archiveClass(db: Database, actor: UserRecord, id: string): Promise<AdminClass> {
  const room = await classFor(db, actor, id);
  const at = nowIso();
  const enrollments = await db.enrollments.list({ classId: id, endedAt: null });
  await Promise.all(enrollments.map((e) => db.enrollments.put({ ...e, endedAt: at })));
  await db.classes.put({ ...room, teacherIds: [], joinCode: null, archivedAt: at, version: room.version + 1 });
  await auditTeachers(db, actor, room.name, room.teacherIds, []);
  await audit(db, actor, actor.schoolId, "class.archived", `${room.name}: ${count(enrollments.length, "enrollment")} ended`);
  return adminClass(db, actor, id);
}

export async function regenerateJoinCode(db: Database, actor: UserRecord, id: string): Promise<AdminClass> {
  const room = await classFor(db, actor, id);
  await db.classes.put({ ...room, joinCode: await newJoinCode(db) });
  await audit(db, actor, actor.schoolId, "class.join_code_changed", room.name);
  return adminClass(db, actor, id);
}

/** Teachers may print cards for their own classes; admins for any class in the school. */
export async function signInCards(db: Database, actor: UserRecord, classId: string): Promise<SignInCards> {
  const room = await requireClass(db, actor, classId);
  if (!(await db.enrollments.list({ classId, endedAt: null })).length) throw new HttpError(409, "This class has no students yet. Import a roster first.");
  const [home, cards] = await Promise.all([school(db, actor.schoolId), issueClassPins(db, actor, classId)]);
  return { schoolName: home.name, className: room.name, joinCode: room.joinCode, cards };
}

/* ---------- staff ---------- */

type PendingLink = Omit<AccessLink, "emailConfigured" | "emailed">;

async function linkFor(db: Database, actor: UserRecord, person: UserRecord, purpose: AccessLink["purpose"]): Promise<PendingLink> {
  if (person.role === "student" || !person.email) throw new HttpError(409, "Students sign in with a PIN. Issue a new PIN instead.");
  if (!person.active) throw new HttpError(409, "Reactivate this account first.");
  const link = await (purpose === "invite" ? createInvite : createReset)(db, actor, person.id);
  return { purpose, name: person.name, email: person.email, url: link.url, expiresAt: link.expiresAt };
}

export async function addStaff(db: Database, actor: UserRecord, body: z.infer<typeof staffBody>): Promise<PendingLink> {
  if (body.role === "safety") await requireFirstSafetyAccount(db, actor);
  if ((await db.users.list({ email: body.email })).length) throw new HttpError(409, EMAIL_TAKEN);
  const person: UserRecord = {
    id: newId("usr"), schoolId: actor.schoolId, name: body.name, role: body.role, email: body.email, grade: null, externalId: null, active: true, accommodations: [],
  };
  await db.users.put(person);
  await audit(db, actor, actor.schoolId, "user.created", `${body.role.replace("_", " ")} account`, person.id);
  if (body.role === "safety") {
    // The one link to a safety account an admin ever sees. After this the team makes its own.
    const link = await issueLink(db, person, "invite", actor.id);
    await audit(db, actor, actor.schoolId, "safety_team.member_added", "First safety account, invited by a school admin", person.id);
    return { purpose: "invite", name: person.name, email: body.email, url: link.url, expiresAt: link.expiresAt };
  }
  return linkFor(db, actor, person, "invite");
}

export async function staffLink(db: Database, actor: UserRecord, userId: string, purpose: AccessLink["purpose"]): Promise<PendingLink> {
  const person = await findPerson(db, actor, userId);
  refuseManagedElsewhere(person);
  if (purpose === "invite" && (await db.credentials.get(userId))) throw new HttpError(409, "This person has already set a password. Send a reset link instead.");
  return linkFor(db, actor, person, purpose);
}

/** Only APP_URL is trusted for links in email: the request's own host can be forged. */
const canEmail = () => emailConfigured() && URL.canParse(process.env.APP_URL ?? "");

/** Runs after the transaction has saved the link. A failed send still returns the link, marked as not emailed. */
export async function deliverLink(link: PendingLink): Promise<AccessLink> {
  if (!canEmail()) return { ...link, emailConfigured: false, emailed: false };
  const invite = link.purpose === "invite";
  try {
    await sendEmail({
      to: link.email,
      subject: invite ? "Set up your Keystone account" : "Reset your Keystone password",
      text: [
        `Hello ${link.name},`, "",
        invite ? "Your school added you to Keystone. Choose a password here:" : "A link to reset your password was created for you:",
        new URL(link.url, process.env.APP_URL).toString(), "",
        "The link works once and expires. If you did not expect this, tell your school.",
      ].join("\n"),
      idempotencyKey: `${link.purpose}-${createHash("sha256").update(link.url).digest("hex").slice(0, 40)}`,
    });
    return { ...link, emailConfigured: true, emailed: true };
  } catch (error) {
    logError("account_link.email_failed", error);
    return { ...link, emailConfigured: true, emailed: false };
  }
}

export async function changeRole(db: Database, actor: UserRecord, userId: string, role: StaffRole): Promise<User> {
  const person = await findPerson(db, actor, userId);
  if (person.role === "student") throw new HttpError(409, "A student account cannot become a staff account.");
  refuseManagedElsewhere(person);
  if (role === "safety") throw new HttpError(403, SAFETY_ONLY);
  if (person.role === role) return userDto(db, person);
  await guardAdmin(db, actor, person, "You cannot change your own role.");
  const next = { ...person, role };
  await db.users.put(next);
  const rooms = (await db.classes.list({ schoolId: actor.schoolId })).filter((c) => c.teacherIds.includes(userId));
  await Promise.all([
    revokeSessions(db, userId),
    ...rooms.map((c) => db.classes.put({ ...c, teacherIds: c.teacherIds.filter((id) => id !== userId), version: c.version + 1 })),
    ...rooms.map((c) => audit(db, actor, actor.schoolId, "class.teacher_removed", c.name, userId)),
  ]);
  await audit(db, actor, actor.schoolId, "user.role_changed", `${person.role.replace("_", " ")} to ${role.replace("_", " ")}`, userId);
  return userDto(db, next);
}

export async function reactivate(db: Database, actor: UserRecord, userId: string): Promise<User> {
  const person = await findPerson(db, actor, userId);
  if (person.active) return userDto(db, person);
  // Its password may still be known to whoever used it, so only the team decides who comes back.
  if (person.role === "safety") throw new HttpError(403, SAFETY_ONLY);
  const next = { ...person, active: true };
  await db.users.put(next);
  await bumpClasses(db, (await db.enrollments.list({ studentId: userId, endedAt: null })).map((e) => e.classId));
  await audit(db, actor, actor.schoolId, "user.reactivated", `${person.role.replace("_", " ")} account`, userId);
  return userDto(db, next);
}

/* ---------- students ---------- */

async function activeStudent(db: Database, actor: UserRecord, userId: string): Promise<UserRecord> {
  const person = await findPerson(db, actor, userId);
  if (person.role !== "student") throw new HttpError(409, "This applies to student accounts only.");
  if (!person.active) throw new HttpError(409, "Reactivate this student first.");
  return person;
}

export async function transferStudent(db: Database, actor: UserRecord, userId: string, classId: string): Promise<User> {
  const [student, room] = await Promise.all([activeStudent(db, actor, userId), classFor(db, actor, classId)]);
  const current = await db.enrollments.list({ studentId: userId, endedAt: null });
  if (current.some((e) => e.classId === classId)) return userDto(db, student);
  const from = await moveStudents(db, [{ id: userId, current }], room);
  await bumpClasses(db, [classId, ...from]);
  await audit(db, actor, actor.schoolId, "student.transferred", `To ${room.name}`, userId);
  return userDto(db, student);
}

export async function studentPin(db: Database, actor: UserRecord, userId: string): Promise<{ pin: string }> {
  await activeStudent(db, actor, userId);
  return issueStudentPin(db, actor, userId);
}

/** Read when an attempt starts and pinned on it, so a change never rewrites an earlier result. */
export async function setAccommodations(db: Database, actor: UserRecord, userId: string, wanted: string[]): Promise<{ accommodations: string[] }> {
  const student = await activeStudent(db, actor, userId);
  const accommodations = [...new Set(wanted)];
  const allowed: readonly string[] = [...ACCOMMODATIONS, ...student.accommodations];
  if (accommodations.some((a) => !allowed.includes(a))) throw new HttpError(400, "Choose accommodations from the list.");
  await db.users.put({ ...student, accommodations });
  // Only the number is logged: the log outlives a deletion request.
  await audit(db, actor, actor.schoolId, "student.accommodations_changed", `${count(accommodations.length, "accommodation")} on record`, userId);
  const enrollment = (await db.enrollments.list({ studentId: userId, endedAt: null }))[0];
  if (enrollment) await bumpClass(db, enrollment.classId);
  return { accommodations };
}

/* ---------- school settings ---------- */

function authorizationStatus(a: Authorization, timeZone: string): AuthorizationDto["status"] {
  const today = localDate(new Date(), timeZone);
  if (a.revokedAt) return "revoked";
  if (a.expiresAt && a.expiresAt.slice(0, 10) < today) return "expired";
  return a.grantedAt.slice(0, 10) > today ? "upcoming" : "active";
}

export async function schoolSettings(db: Database, actor: UserRecord): Promise<SchoolSettings> {
  const where = { schoolId: actor.schoolId };
  const [home, contacts, authorizations, users] = await Promise.all([
    school(db, actor.schoolId), db.safetyContacts.list(where), db.authorizations.list(where), db.users.list(where),
  ]);
  const names = new Map(users.map((u) => [u.id, u.name]));
  return {
    id: home.id, name: home.name, timeZone: home.timeZone, emailConfigured: emailConfigured(),
    safetyContacts: contacts.sort((a, b) => Number(b.active) - Number(a.active) || a.priority - b.priority)
      .map(({ id, name, email, priority, active }) => ({ id, name, email, priority, active })),
    authorizations: authorizations.sort((a, b) => b.grantedAt.localeCompare(a.grantedAt)).map((a) => ({
      id: a.id, kind: a.kind, subjectName: a.subjectUserId ? names.get(a.subjectUserId) ?? "Removed account" : null, grantedByName: a.grantedByName,
      documentRef: a.documentRef, grantedAt: a.grantedAt, expiresAt: a.expiresAt, revokedAt: a.revokedAt, status: authorizationStatus(a, home.timeZone),
    })),
  };
}

/** Named zones only. Fixed offsets such as "+05:00" are valid to Intl but ignore daylight saving. */
function validTimeZone(zone: string): boolean {
  if (zone !== "UTC" && !/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)+$/.test(zone)) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

export async function updateSchool(db: Database, actor: UserRecord, body: z.infer<typeof schoolBody>): Promise<SchoolSettings> {
  if (!validTimeZone(body.timeZone)) throw new HttpError(400, "Choose a time zone from the list.");
  await db.schools.put({ ...(await school(db, actor.schoolId)), ...body });
  await audit(db, actor, actor.schoolId, "school.updated", `${body.name}, ${body.timeZone}`);
  return schoolSettings(db, actor);
}

/** Creates a contact, or changes the one named by `id`. */
export async function saveSafetyContact(db: Database, actor: UserRecord, id: string | null, body: z.infer<typeof safetyContactBody>): Promise<SchoolSettings> {
  const contacts = await db.safetyContacts.list({ schoolId: actor.schoolId });
  const existing = contacts.find((c) => c.id === id);
  if (id && !existing) throw new HttpError(404, "That contact was not found.");
  if (contacts.some((c) => c.id !== id && c.email === body.email)) throw new HttpError(409, "This email is already on the contact list.");
  await db.safetyContacts.put({
    id: existing?.id ?? newId("sfc"), schoolId: actor.schoolId, name: body.name, email: body.email, active: body.active ?? existing?.active ?? true,
    priority: existing?.priority ?? Math.max(0, ...contacts.map((c) => c.priority)) + 1, createdAt: existing?.createdAt ?? nowIso(),
  });
  const action = !existing ? "added" : body.active === false && existing.active ? "deactivated" : body.active && !existing.active ? "reactivated" : "changed";
  await audit(db, actor, actor.schoolId, `safety_contact.${action}`, "Safety contact list");
  return schoolSettings(db, actor);
}

export async function orderSafetyContacts(db: Database, actor: UserRecord, ids: string[]): Promise<SchoolSettings> {
  const contacts = await db.safetyContacts.list({ schoolId: actor.schoolId });
  const active = contacts.filter((c) => c.active);
  if (new Set(ids).size !== ids.length || ids.length !== active.length || active.some((c) => !ids.includes(c.id))) {
    throw new HttpError(409, "The contact list has changed. Reload and try again.");
  }
  const rest = contacts.filter((c) => !c.active).map((c) => c.id);
  await Promise.all([...ids, ...rest].map((id, i) => db.safetyContacts.put({ ...contacts.find((c) => c.id === id)!, priority: i + 1 })));
  await audit(db, actor, actor.schoolId, "safety_contact.reordered", "Safety contact list");
  return schoolSettings(db, actor);
}

export async function addAuthorization(db: Database, actor: UserRecord, body: z.infer<typeof authorizationBody>): Promise<SchoolSettings> {
  if (body.expiresAt && body.expiresAt < body.grantedAt) throw new HttpError(400, "The end date must be on or after the start date.");
  let subjectUserId: string | null = null;
  if (body.kind === "guardian_consent" || body.kind === "staff_access") {
    if (!body.subjectUserId) throw new HttpError(400, "Choose the person this authorization is about.");
    const subject = await findPerson(db, actor, body.subjectUserId);
    if ((subject.role === "student") !== (body.kind === "guardian_consent")) throw new HttpError(400, "Guardian consent is for a student; staff access is for a staff member.");
    subjectUserId = subject.id;
  }
  await db.authorizations.put({
    id: newId("ath"), schoolId: actor.schoolId, kind: body.kind, subjectUserId, grantedByName: body.grantedByName, documentRef: body.documentRef,
    grantedAt: `${body.grantedAt}T00:00:00.000Z`, expiresAt: body.expiresAt ? `${body.expiresAt}T23:59:59.000Z` : null, revokedAt: null,
  });
  await audit(db, actor, actor.schoolId, "authorization.recorded", body.kind.replace("_", " "), subjectUserId);
  return schoolSettings(db, actor);
}

export async function revokeAuthorization(db: Database, actor: UserRecord, id: string): Promise<SchoolSettings> {
  const record = await db.authorizations.get(id);
  if (!record || record.schoolId !== actor.schoolId) throw new HttpError(404, "That authorization was not found.");
  if (!record.revokedAt) {
    await db.authorizations.put({ ...record, revokedAt: nowIso() });
    await audit(db, actor, actor.schoolId, "authorization.revoked", record.kind.replace("_", " "), record.subjectUserId);
  }
  return schoolSettings(db, actor);
}
