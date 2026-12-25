/** School administration: overview, people, roster import, data requests and the audit trail. All school-scoped. */
import type { z } from "zod";
import type {
  AdminOverview, AdminPerson, AuditEvent, AuditPage, DataRequest, RosterCommit, RosterPreview, User, dataRequestBody, rejectRequestBody, verifyRequestBody,
} from "@/domain/contracts";
import { ensureItems } from "../curriculum/registry";
import { getItem } from "../curriculum/release";
import { HttpError } from "../errors";
import type { Database } from "../store/repository";
import type { AuditRecord, ClassRoom, DataRequestRecord, Enrollment, UserRecord } from "../store/types";
import { activeMinutes, localDate, newId, nowIso, shiftDate } from "../util";
import { managedElsewhere, revokeSessions } from "./accounts";
import { audit, bumpClass, school, skillTitle, userDto } from "./common";
import { csvCell } from "./report";

const ERASED = "Deleted student";
/** The pseudonymous row that remains after a deletion request. It can never be used again. */
export const isErased = (user: UserRecord) => user.role === "student" && !user.active && user.name === ERASED && !user.externalId;

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
export const bumpClasses = (db: Database, ids: string[]) => Promise.all([...new Set(ids)].map((id) => bumpClass(db, id)));

/** Everyone, every class and every current enrollment in one school, in two rounds of queries. */
export async function schoolRoster(db: Database, schoolId: string) {
  const [users, classes] = await Promise.all([db.users.list({ schoolId }), db.classes.list({ schoolId })]);
  const enrollments = (await Promise.all(classes.map((c) => db.enrollments.list({ classId: c.id, endedAt: null })))).flat();
  return { users, classes, enrollments };
}

export async function findPerson(db: Database, actor: UserRecord, userId: string): Promise<UserRecord> {
  const person = await db.users.get(userId);
  if (!person || person.schoolId !== actor.schoolId || isErased(person)) throw new HttpError(404, "That person was not found.");
  return person;
}

export async function overview(db: Database, user: UserRecord, days: number): Promise<AdminOverview> {
  const home = await school(db, user.schoolId);
  const zone = home.timeZone;
  const today = localDate(new Date(), zone);
  const from = shiftDate(today, -(days - 1));
  const within = (at: string) => localDate(at, zone) >= from;

  const { users, classes: allRooms, enrollments } = await schoolRoster(db, user.schoolId);
  const known = new Map(users.map((u) => [u.id, u]));
  const rooms = allRooms.filter((r) => !r.archivedAt);
  const loaded = await Promise.all(rooms.map((r) => Promise.all([db.activity.list({ classId: r.id }), db.events.list({ classId: r.id })])));

  const eligible = new Set<string>();
  const active = new Set<string>();
  const dailyActive = new Map<string, Set<string>>();
  const dailyValidated = new Map<string, number>();
  let submitted = 0;
  const classes = rooms.map((room, index): AdminOverview["classes"][number] => {
    const roster = new Set(enrollments.filter((e) => e.classId === room.id && known.get(e.studentId)?.active).map((e) => e.studentId));
    roster.forEach((id) => eligible.add(id));
    const intervals = loaded[index][0].filter((i) => roster.has(i.studentId) && within(i.startAt));
    const events = loaded[index][1].filter((e) => roster.has(e.studentId) && within(e.at));
    const present = new Set(intervals.map((i) => i.studentId));
    present.forEach((id) => active.add(id));
    for (const interval of intervals) {
      const date = localDate(interval.startAt, zone);
      dailyActive.set(date, (dailyActive.get(date) ?? new Set()).add(interval.studentId));
    }
    submitted += events.filter((e) => e.type === "check_submitted").length;
    const mastered = events.filter((e) => e.type === "mastery_validated");
    for (const event of mastered) {
      const date = localDate(event.at, zone);
      dailyValidated.set(date, (dailyValidated.get(date) ?? 0) + 1);
    }
    // Rounded per student first, so this agrees with the class report.
    const minutes = [...present].reduce((sum, id) => sum + activeMinutes(intervals.filter((i) => i.studentId === id)), 0);
    const teacher = room.teacherIds.map((id) => known.get(id)?.name).filter(Boolean).join(", ") || "Unassigned";
    return { id: room.id, name: room.name, teacher, students: roster.size, active: present.size, validated: mastered.length, minutes };
  });
  const validated = classes.reduce((sum, c) => sum + c.validated, 0);
  return {
    days, schoolName: home.name, eligible: eligible.size, activeStudents: active.size, activeMinutes: classes.reduce((sum, c) => sum + c.minutes, 0),
    skillsValidated: validated, checksSubmitted: submitted, checksPassed: validated, classes,
    trend: Array.from({ length: days }, (_, i) => {
      const date = shiftDate(from, i);
      return { date, activeStudents: dailyActive.get(date)?.size ?? 0, validated: dailyValidated.get(date) ?? 0 };
    }),
  };
}

export async function people(db: Database, user: UserRecord): Promise<AdminPerson[]> {
  // Credentials and tokens carry no school id. One unfiltered read beats one query per person at pilot size.
  const [{ users, classes, enrollments }, credentials, tokens] = await Promise.all([
    schoolRoster(db, user.schoolId), db.credentials.list(), db.accountTokens.list({ usedAt: null }),
  ]);
  const ready = new Set(credentials.map((c) => c.id));
  const invited = new Set(tokens.filter((t) => t.expiresAt > nowIso()).map((t) => t.userId));
  const classIds = (person: UserRecord) => {
    if (person.role === "student") return enrollments.filter((e) => e.studentId === person.id).map((e) => e.classId);
    if (person.role === "teacher") return classes.filter((c) => c.teacherIds.includes(person.id)).map((c) => c.id);
    return person.role === "school_admin" ? classes.map((c) => c.id) : [];
  };
  return users.filter((u) => !isErased(u)).sort(byName).map((u) => ({
    id: u.id, name: u.name, role: u.role, schoolId: u.schoolId, active: u.active, classIds: classIds(u),
    ...(u.email ? { email: u.email } : {}), ...(u.grade ? { grade: u.grade } : {}),
    externalId: u.externalId, accommodations: u.accommodations,
    signIn: ready.has(u.id) ? "ready" : invited.has(u.id) ? "invited" : "not_set_up", managedBy: managedElsewhere(u),
  }));
}

/** Applies to losing the admin role and to losing the account. Someone must always be able to run the school. */
export async function guardAdmin(db: Database, actor: UserRecord, target: UserRecord, own: string) {
  if (target.id === actor.id) throw new HttpError(409, own);
  if (target.role !== "school_admin" || !target.active) return;
  const admins = await db.users.list({ schoolId: actor.schoolId, role: "school_admin", active: true });
  if (admins.length < 2) throw new HttpError(409, "This is the last active admin. Add another admin first.");
}

export async function deactivate(db: Database, actor: UserRecord, userId: string): Promise<User> {
  const target = await findPerson(db, actor, userId);
  await guardAdmin(db, actor, target, "You cannot deactivate your own account.");
  if (!target.active) return userDto(db, target);
  if (target.role === "safety") {
    const team = await db.users.list({ schoolId: actor.schoolId, role: "safety", active: true });
    if (team.length < 2) throw new HttpError(409, "This is the last active safety account. Someone has to be able to read safety cases, so the safety team must add a colleague first.");
    await audit(db, actor, actor.schoolId, "safety_team.member_deactivated", "Safety account deactivated", target.id);
  }
  const next = { ...target, active: false };
  await db.users.put(next);
  const [enrollments, links] = await Promise.all([
    db.enrollments.list({ studentId: target.id, endedAt: null }), db.accountTokens.list({ userId: target.id, usedAt: null }), revokeSessions(db, target.id),
  ]);
  await Promise.all([bumpClasses(db, enrollments.map((e) => e.classId)), ...links.map((link) => db.accountTokens.delete(link.id))]);
  await audit(db, actor, actor.schoolId, "user.deactivated", `${target.role.replace("_", " ")} account`, target.id);
  return userDto(db, next);
}

/**
 * Moves students into a class and returns the classes they left. Finished work keeps the class it was done in;
 * open work follows the student, so nothing has to be started again and the new teacher sees it.
 */
export async function moveStudents(db: Database, students: { id: string; current: Enrollment[]; isNew?: boolean }[], room: ClassRoom): Promise<string[]> {
  const moving = students.filter((s) => !s.current.some((e) => e.classId === room.id));
  const at = nowIso();
  const ending = moving.flatMap((s) => s.current);
  await Promise.all(ending.map((e) => db.enrollments.put({ ...e, endedAt: at })));
  await Promise.all(moving.map((s) => db.enrollments.put({ id: newId("enr"), classId: room.id, studentId: s.id, startedAt: at, endedAt: null })));
  const existing = moving.filter((s) => !s.isNew);
  const [assignments, sessions, flags] = await Promise.all([
    Promise.all(existing.map((s) => db.assignments.list({ studentId: s.id, status: "open" }))),
    Promise.all(existing.map((s) => db.sessions.list({ studentId: s.id, closed: false }))),
    Promise.all(existing.map((s) => db.flags.list({ studentId: s.id }))),
  ]);
  await Promise.all(assignments.flat().map((a) => db.assignments.put({ ...a, classId: room.id })));
  await Promise.all(sessions.flat().map((s) => db.sessions.put({ ...s, classId: room.id })));
  await Promise.all(flags.flat().filter((f) => f.status !== "resolved").map((f) => db.flags.put({ ...f, classId: room.id })));
  return ending.map((e) => e.classId);
}

/* ---------- roster import ---------- */

const HEADER = ["external_id", "name", "grade", "status"];

/** Minimal RFC 4180 reader: quoted fields, doubled quotes, CR/LF line endings. */
export function parseCsv(text: string): { line: number; cells: string[] }[] {
  const rows: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  let line = 1;
  let start = 1;
  const source = text.replace(/^\uFEFF/, "");
  const endRow = () => {
    cells.push(cell);
    if (cells.some((c) => c.trim() !== "")) rows.push({ line: start, cells: cells.map((c) => c.trim()) });
    cells = [];
    cell = "";
  };
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (char === "\n") line++;
    if (quoted) {
      if (char !== '"') cell += char;
      else if (source[i + 1] === '"') cell += source[++i];
      else quoted = false;
    } else if (char === '"' && cell === "") quoted = true;
    else if (char === ",") {
      cells.push(cell);
      cell = "";
    } else if (char === "\n") {
      endRow();
      start = line;
    } else if (char !== "\r") cell += char;
  }
  endRow();
  return rows;
}

type Row = RosterPreview["rows"][number];

/** A class in the admin's own school that is still in use. */
export async function classFor(db: Database, actor: UserRecord, classId: string): Promise<ClassRoom> {
  const room = await db.classes.get(classId);
  if (!room || room.schoolId !== actor.schoolId) throw new HttpError(404, "That class was not found.");
  if (room.archivedAt) throw new HttpError(409, "That class is archived.");
  return room;
}

/** Compares a file with the current roster. Stable external ids reconcile rows, so re-imports change nothing. */
async function reconcile(db: Database, actor: UserRecord, classId: string, csv: string): Promise<Row[]> {
  const parsed = parseCsv(csv);
  const header = parsed.shift()?.cells.map((c) => c.toLowerCase());
  if (!header || header.join(",") !== HEADER.join(",")) throw new HttpError(400, `The first row must be: ${HEADER.join(",")}`);
  if (parsed.length > 2000) throw new HttpError(400, "Import at most 2000 rows at a time.");

  const users = await db.users.list({ schoolId: actor.schoolId });
  const enrolled = new Set((await db.enrollments.list({ classId, endedAt: null })).map((e) => e.studentId));
  const seen = new Set<string>();
  return parsed.map(({ line, cells }): Row => {
    const [externalId = "", name = "", grade = "", status = ""] = cells;
    const row = (action: Row["action"], message: string | null): Row => ({ line, externalId, name, grade, action, message });
    const fail = (message: string) => row("error", message);
    if (cells.length !== HEADER.length) return fail(`Expected ${HEADER.length} columns, found ${cells.length}.`);
    if (!/^[A-Za-z0-9._-]{1,40}$/.test(externalId)) return fail("external_id is required: letters, numbers, dot, dash or underscore.");
    if (seen.has(externalId)) return fail("This external_id appears more than once in the file.");
    seen.add(externalId);
    if (!name || name.length > 80) return fail("name is required and must be 80 characters or fewer.");
    if (!/^[3-8]$/.test(grade)) return fail("grade must be a number from 3 to 8.");
    const state = status.toLowerCase();
    if (state !== "active" && state !== "inactive") return fail("status must be active or inactive.");

    const existing = users.find((u) => u.externalId === externalId);
    if (existing && existing.role !== "student") return fail("This external_id belongs to a staff account.");
    if (state === "inactive") {
      if (!existing) return fail("No student with this external_id exists to deactivate.");
      return existing.active ? row("deactivate", "Access will end. Learning history is kept.") : row("unchanged", "Already inactive.");
    }
    if (!existing) return row("create", null);
    const changes = [
      existing.name !== name ? `name was "${existing.name}"` : null,
      existing.grade !== Number(grade) ? `grade was ${existing.grade}` : null,
      !existing.active ? "account will be reactivated" : null,
      !enrolled.has(existing.id) ? "will be added to this class" : null,
    ].filter(Boolean);
    return changes.length ? row("update", changes.join(", ")) : row("unchanged", null);
  });
}

const summarize = (rows: Row[]) => {
  const count = (action: Row["action"]) => rows.filter((r) => r.action === action).length;
  return { create: count("create"), update: count("update"), unchanged: count("unchanged"), deactivate: count("deactivate"), error: count("error") };
};

export async function rosterPreview(db: Database, actor: UserRecord, classId: string, csv: string): Promise<RosterPreview> {
  await classFor(db, actor, classId);
  const rows = await reconcile(db, actor, classId, csv);
  const preview = { importId: newId("imp"), classId, rows, summary: summarize(rows) };
  await db.imports.put({ id: preview.importId, schoolId: actor.schoolId, classId, createdBy: actor.id, createdAt: nowIso(), csv, preview, committed: null });
  return preview;
}

export async function rosterCommit(db: Database, actor: UserRecord, importId: string): Promise<RosterCommit> {
  const staged = await db.imports.get(importId);
  if (!staged || staged.schoolId !== actor.schoolId) throw new HttpError(404, "That import was not found. Upload the file again.");
  if (staged.committed) return { ...staged.committed, replayed: true };
  const room = await classFor(db, actor, staged.classId);

  // Recomputed now, so changes made since the preview cannot cause duplicates.
  const rows = await reconcile(db, actor, room.id, staged.csv);
  const { users, enrollments } = await schoolRoster(db, actor.schoolId);
  const known = new Map(users.filter((u) => u.externalId).map((u) => [u.externalId, u]));
  const enrolled = (studentId: string) => enrollments.filter((e) => e.studentId === studentId);
  const of = (action: Row["action"]) => rows.filter((r) => r.action === action);

  const created = of("create").map((row): UserRecord => ({
    id: newId("stu"), schoolId: actor.schoolId, name: row.name, role: "student", email: null, grade: Number(row.grade),
    externalId: row.externalId, active: true, accommodations: [],
  }));
  const updated = of("update").map((row): UserRecord => ({ ...known.get(row.externalId)!, name: row.name, grade: Number(row.grade), active: true }));
  const removed = of("deactivate").map((row): UserRecord => ({ ...known.get(row.externalId)!, active: false }));
  await Promise.all([...created, ...updated, ...removed].map((student) => db.users.put(student)));

  const left = removed.flatMap((student) => enrolled(student.id));
  await Promise.all([
    ...removed.map((student) => revokeSessions(db, student.id)), ...left.map((e) => db.enrollments.put({ ...e, endedAt: nowIso() })),
  ]);
  const from = await moveStudents(db, [
    ...created.map((s) => ({ id: s.id, current: [], isNew: true })), ...updated.map((s) => ({ id: s.id, current: enrolled(s.id) })),
  ], room);
  const totals = { created: created.length, updated: updated.length, deactivated: removed.length };
  await db.imports.put({ ...staged, committed: totals });
  await audit(db, actor, actor.schoolId, "roster.imported", `${room.name}: ${totals.created} created, ${totals.updated} updated, ${totals.deactivated} deactivated`);
  await bumpClasses(db, [room.id, ...from, ...left.map((e) => e.classId)]);
  return { ...totals, replayed: false };
}

/* ---------- data requests ---------- */

function dataRequestDto(record: DataRequestRecord, student: UserRecord | undefined): DataRequest {
  return {
    id: record.id, type: record.type, status: record.status, studentId: record.studentId, studentName: student?.name ?? ERASED,
    requestedBy: record.requestedBy, createdAt: record.createdAt, completedAt: record.completedAt, receipt: record.receipt,
  };
}

export async function dataRequests(db: Database, actor: UserRecord): Promise<DataRequest[]> {
  const [list, users] = await Promise.all([db.dataRequests.list({ schoolId: actor.schoolId }), db.users.list({ schoolId: actor.schoolId })]);
  const known = new Map(users.map((u) => [u.id, u]));
  return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((record) => dataRequestDto(record, known.get(record.studentId)));
}

export async function createDataRequest(db: Database, actor: UserRecord, body: z.infer<typeof dataRequestBody>): Promise<DataRequest> {
  const student = await db.users.get(body.studentId);
  if (!student || student.schoolId !== actor.schoolId || student.role !== "student" || isErased(student)) throw new HttpError(404, "That student was not found.");
  const record: DataRequestRecord = {
    id: newId("dr"), schoolId: actor.schoolId, type: body.type, status: "received", studentId: student.id, requestedBy: body.requestedBy,
    createdAt: nowIso(), completedAt: null, receipt: null,
  };
  await db.dataRequests.put(record);
  await audit(db, actor, actor.schoolId, "data_request.created", `${body.type} request ${record.id}`, student.id);
  return dataRequestDto(record, student);
}

async function requestFor(db: Database, actor: UserRecord, id: string): Promise<DataRequestRecord> {
  const record = await db.dataRequests.get(id);
  if (!record || record.schoolId !== actor.schoolId) throw new HttpError(404, "That request was not found.");
  return record;
}

const VERIFIED_BY = { in_person: "in person", known_contact: "through the contact on file", signed_form: "with a signed school form" } as const;

export async function verifyDataRequest(db: Database, actor: UserRecord, id: string, body: z.infer<typeof verifyRequestBody>): Promise<DataRequest> {
  const record = await requestFor(db, actor, id);
  const student = await db.users.get(record.studentId);
  if (record.status === "verified") return dataRequestDto(record, student);
  if (record.status !== "received") throw new HttpError(409, "This request is already closed.");
  const next = await db.dataRequests.put({ ...record, status: "verified" });
  await audit(db, actor, actor.schoolId, "data_request.verified", `${record.type} request ${record.id}, requester checked ${VERIFIED_BY[body.method]}`, record.studentId);
  return dataRequestDto(next, student);
}

export async function rejectDataRequest(db: Database, actor: UserRecord, id: string, body: z.infer<typeof rejectRequestBody>): Promise<DataRequest> {
  const record = await requestFor(db, actor, id);
  if (record.status === "completed" || record.status === "rejected") throw new HttpError(409, "This request is already closed.");
  const next = await db.dataRequests.put({ ...record, status: "rejected", completedAt: nowIso(), receipt: `Rejected ${record.id}: ${body.reason}` });
  // The reason is free text, so it stays on the request and out of the permanent log.
  await audit(db, actor, actor.schoolId, "data_request.rejected", `${record.type} request ${record.id}`, record.studentId);
  return dataRequestDto(next, await db.users.get(record.studentId));
}

/** Everything held about one student that the school may release, as plain JSON. */
export async function exportDataRequest(db: Database, actor: UserRecord, id: string) {
  const record = await requestFor(db, actor, id);
  if (record.type !== "access") throw new HttpError(409, "Only access requests have a download.");
  if (record.status !== "verified" && record.status !== "completed") throw new HttpError(409, "Verify the requester before downloading records.");
  const student = await db.users.get(record.studentId);
  if (!student || isErased(student)) throw new HttpError(409, "This student's records have been deleted.");
  const mine = { studentId: student.id };
  const [home, rooms, enrollments, assignments, sessions, responses, skills, placements, events, messages, flags, activity, consents] = await Promise.all([
    school(db, actor.schoolId), db.classes.list({ schoolId: actor.schoolId }), db.enrollments.list(mine), db.assignments.list(mine), db.sessions.list(mine),
    db.responses.list(mine), db.skillStates.list(mine), db.placements.list(mine), db.events.list(mine), db.messages.list(mine), db.flags.list(mine),
    db.activity.list(mine), db.authorizations.list({ schoolId: actor.schoolId, subjectUserId: student.id }),
  ]);
  const className = (classId: string) => rooms.find((r) => r.id === classId)?.name ?? null;
  const releaseOf = new Map(sessions.map((s) => [s.id, s.releaseId]));
  await ensureItems(db, responses.map((r) => r.itemId), [...releaseOf.values()]);
  await audit(db, actor, actor.schoolId, "data_request.exported", `access request ${record.id}`, student.id);
  return {
    request: { id: record.id, requestedBy: record.requestedBy, recordedAt: record.createdAt, exportedAt: nowIso() },
    school: home.name,
    student: { id: student.id, name: student.name, grade: student.grade, schoolId: student.externalId, active: student.active, accommodations: student.accommodations },
    enrollments: enrollments.map((e) => ({ class: className(e.classId), startedAt: e.startedAt, endedAt: e.endedAt })),
    authorizations: consents.map((a) => ({ kind: a.kind, grantedBy: a.grantedByName, document: a.documentRef, grantedAt: a.grantedAt, expiresAt: a.expiresAt, revokedAt: a.revokedAt })),
    assignments: assignments.map((a) => ({ class: className(a.classId), type: a.type, skill: skillTitle(a.skillId), dueDate: a.dueDate, teacherReason: a.overrideReason, status: a.status, createdAt: a.createdAt })),
    sessions: sessions.map((s) => ({
      id: s.id, class: className(s.classId), kind: s.kind, phase: s.phase, skill: skillTitle(s.skillId), startedAt: s.createdAt, updatedAt: s.updatedAt,
      accommodations: s.accommodations, curriculumRelease: s.releaseId, scoringPolicy: s.policyVersion, result: s.result,
    })),
    answers: responses.map((r) => {
      const item = getItem(r.itemId, releaseOf.get(r.sessionId));
      return {
        sessionId: r.sessionId, at: r.at, phase: r.phase, skill: skillTitle(r.skillId), question: item?.prompt ?? null,
        answer: item?.choices?.find((c) => c.id === r.answer)?.label ?? r.answer, correct: r.correct, unsure: r.unsure,
      };
    }),
    skills: skills.map((s) => ({ skill: skillTitle(s.skillId), status: s.status, lastScore: s.lastScore, validatedAt: s.validatedAt, retainedAt: s.retainedAt, retentionDueAt: s.retentionDueAt })),
    placement: placements.map((p) => ({ at: p.at, estimates: p.estimates })),
    timeline: events.map((e) => ({ at: e.at, event: e.label, detail: e.detail })),
    tutorMessages: messages.filter((m) => !m.restricted).map((m) => ({ sessionId: m.sessionId, at: m.at, from: m.role, text: m.text })),
    teacherFlags: flags.map((f) => ({ title: f.title, reason: f.reason, status: f.status, openedAt: f.openedAt, resolvedAt: f.resolvedAt, note: f.note })),
    activity: activity.map((a) => ({ startedAt: a.startAt, endedAt: a.endAt })),
    // Always present, so it does not reveal whether anything was withheld.
    notIncluded: "Safety records are restricted. If the requester asks about them, the school's safety staff decide what can be released.",
  };
}

/**
 * Removes the student's learning records and identity. Safety cases and their alert history are a retention
 * exception. Children go before parents, and running it again finds nothing left to remove.
 */
async function eraseStudent(db: Database, record: DataRequestRecord): Promise<string> {
  const { studentId, schoolId } = record;
  const mine = { studentId };
  const [student, sessions, assignments, enrollments, cases, tokens, credential, consents, imports, outbox, requests] = await Promise.all([
    db.users.get(studentId), db.sessions.list(mine), db.assignments.list(mine), db.enrollments.list(mine), db.safetyCases.list(mine),
    db.accountTokens.list({ userId: studentId }), db.credentials.get(studentId), db.authorizations.list({ schoolId, subjectUserId: studentId }),
    db.imports.list({ schoolId }), db.outbox.list({ schoolId }), db.dataRequests.list({ schoolId, studentId }),
  ]);
  const drop = async (table: { delete(id: string): Promise<void> }, rows: { id: string }[]) => {
    await Promise.all(rows.map((row) => table.delete(row.id)));
    return rows.length;
  };
  const [answers, skills, placements, timeline, messages, flags, activity] = await Promise.all([
    db.responses.list(mine).then((rows) => drop(db.responses, rows)), db.skillStates.list(mine).then((rows) => drop(db.skillStates, rows)),
    db.placements.list(mine).then((rows) => drop(db.placements, rows)), db.events.list(mine).then((rows) => drop(db.events, rows)),
    db.messages.list(mine).then((rows) => drop(db.messages, rows)), db.flags.list(mine).then((rows) => drop(db.flags, rows)),
    db.activity.list(mine).then((rows) => drop(db.activity, rows)), drop(db.accountTokens, tokens), drop(db.authorizations, consents),
    db.streaks.delete(studentId), db.presence.delete(studentId), db.credentials.delete(studentId), revokeSessions(db, studentId),
  ]);
  await drop(db.sessions, sessions);
  await drop(db.assignments, assignments);
  await drop(db.enrollments, enrollments);

  // Staged roster files hold the names and ids of the students in them.
  if (student?.externalId) await drop(db.imports, imports.filter((i) => i.preview.rows.some((r) => r.externalId === student.externalId)));
  // Operational events stay, without anything that points to the student.
  const own = new Set<unknown>([studentId, ...sessions.map((s) => s.id)]);
  const clear = <T>(value: T) => (own.has(value) ? null : value);
  const linked = outbox.filter((e) => [e.subjectId, e.actorId, e.sessionId, ...Object.values(e.payload)].some((value) => own.has(value)));
  await Promise.all(linked.map((e) => db.outbox.put({
    ...e, subjectId: clear(e.subjectId), actorId: clear(e.actorId), sessionId: clear(e.sessionId),
    payload: Object.fromEntries(Object.entries(e.payload).map(([key, value]) => [key, clear(value)])),
  })));
  // Earlier requests can name a parent or repeat details in a reason, and nothing is left for an open one to act on.
  await Promise.all(requests.filter((r) => r.id !== record.id).map((r) => db.dataRequests.put({
    ...r, requestedBy: "Removed with the student's records", status: r.status === "completed" ? "completed" : "rejected", completedAt: r.completedAt ?? nowIso(),
    receipt: `Closed ${r.id}: the student's records were deleted.`,
  })));
  if (student) await db.users.put({ ...student, name: ERASED, email: null, externalId: null, grade: null, active: false, accommodations: [] });

  const counts: [string, number][] = [
    ["sessions", sessions.length], ["answers", answers], ["skill records", skills], ["placement results", placements], ["timeline events", timeline],
    ["tutor messages", messages], ["flags", flags], ["activity intervals", activity], ["assignments", assignments.length],
    ["enrollments", enrollments.length], ["consent records", consents.length], ["sign-in credentials", (credential ? 1 : 0) + tokens.length],
  ];
  const kept = cases.length
    ? `${cases.length} safety case(s) and their alert history retained under the safety retention exception.`
    : "No retention exceptions applied.";
  return `Deleted ${counts.map(([label, n]) => `${n} ${label}`).join(", ")}. Sign-in sessions and access links revoked; identity removed. Exports are generated on demand and none are stored. ${kept} This request and the audit log are kept without the student's name.`;
}

export async function completeDataRequest(db: Database, actor: UserRecord, id: string): Promise<DataRequest> {
  const record = await requestFor(db, actor, id);
  if (record.status === "completed") return dataRequestDto(record, await db.users.get(record.studentId));
  if (record.status === "rejected") throw new HttpError(409, "This request was rejected.");
  if (record.status !== "verified") throw new HttpError(409, "Verify the requester before completing this request.");

  const mine = { studentId: record.studentId };
  let receipt: string;
  if (record.type === "deletion") {
    const enrollments = await db.enrollments.list(mine);
    receipt = await eraseStudent(db, record);
    await bumpClasses(db, enrollments.map((e) => e.classId));
  } else if (record.type === "access") {
    const [sessions, answers, messages, downloads] = await Promise.all([
      db.sessions.list(mine), db.responses.list(mine), db.messages.list(mine), db.audit.list({ schoolId: actor.schoolId, action: "data_request.exported" }),
    ]);
    if (!downloads.some((e) => e.target.endsWith(record.id))) throw new HttpError(409, "Download the records before completing this request.");
    receipt = `Records released: ${sessions.length} sessions, ${answers.length} answers and ${messages.filter((m) => !m.restricted).length} tutor messages on file at completion.`;
  } else {
    receipt = "Correction confirmed against the school record.";
  }
  const done: DataRequestRecord = { ...record, status: "completed", completedAt: nowIso(), receipt: `Receipt ${record.id}: ${receipt}` };
  await db.dataRequests.put(done);
  await audit(db, actor, actor.schoolId, "data_request.completed", `${record.type} request ${record.id}`, record.studentId);
  return dataRequestDto(done, await db.users.get(record.studentId));
}

/* ---------- audit log ---------- */

export interface AuditFilter { action?: string; person?: string; from?: string; to?: string }
const AUDIT_PAGE = 50;

/** Reads the school's whole log and filters here. Fine for a pilot; a date index is the next step if it grows past tens of thousands of rows. */
async function searchAudit(db: Database, actor: UserRecord, filter: AuditFilter) {
  const [home, recorded, users] = await Promise.all([
    school(db, actor.schoolId), db.audit.list({ schoolId: actor.schoolId }), db.users.list({ schoolId: actor.schoolId }),
  ]);
  // Rows about cases would tell an admin that a student disclosed something, and when. Safety staff read them in safetyLog.
  const all = recorded.filter((e) => !e.action.startsWith("safety."));
  const names = new Map(users.map((u) => [u.id, u.name]));
  const matches = all.filter((e) => {
    if (filter.action && e.action !== filter.action) return false;
    if (filter.person && e.actorId !== filter.person && e.targetUserId !== filter.person) return false;
    if (!filter.from && !filter.to) return true;
    const date = localDate(e.at, home.timeZone);
    return (!filter.from || date >= filter.from) && (!filter.to || date <= filter.to);
  }).sort((a, b) => b.at.localeCompare(a.at));
  const dto = (entry: AuditRecord): AuditEvent => {
    const about = entry.targetUserId ? names.get(entry.targetUserId) ?? ERASED : null;
    return {
      id: entry.id, at: entry.at, actor: entry.actorId ? names.get(entry.actorId) ?? "Removed account" : "System", action: entry.action,
      target: about ? `${entry.target} (${about})` : entry.target,
    };
  };
  return { all, users, matches, dto };
}

export async function auditLog(db: Database, actor: UserRecord): Promise<AuditEvent[]> {
  const { matches, dto } = await searchAudit(db, actor, {});
  return matches.slice(0, 200).map(dto);
}

export async function auditPage(db: Database, actor: UserRecord, filter: AuditFilter, page: number): Promise<AuditPage> {
  const { all, users, matches, dto } = await searchAudit(db, actor, filter);
  const seen = new Set(all.flatMap((e) => [e.actorId, e.targetUserId]));
  const pages = Math.max(1, Math.ceil(matches.length / AUDIT_PAGE));
  const current = Math.min(page, pages);
  return {
    events: matches.slice((current - 1) * AUDIT_PAGE, current * AUDIT_PAGE).map(dto), total: matches.length, page: current, pages,
    actions: [...new Set(all.map((e) => e.action))].sort(),
    people: users.filter((u) => seen.has(u.id) && !isErased(u)).sort(byName).map((u) => ({ id: u.id, name: u.name })),
  };
}

export async function auditCsv(db: Database, actor: UserRecord, filter: AuditFilter): Promise<string> {
  const { matches, dto } = await searchAudit(db, actor, filter);
  await audit(db, actor, actor.schoolId, "audit.exported", `${matches.length} event(s)`);
  const lines = matches.map(dto).map((e) => [e.at, e.actor, e.action, e.target].map(csvCell).join(","));
  return ["time_utc,actor,action,target", ...lines, ""].join("\r\n");
}
