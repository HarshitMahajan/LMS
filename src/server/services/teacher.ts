/** Classroom views and teacher actions. Every entry point checks the class against the signed-in adult. */
import type { z } from "zod";
import type {
  AssignResult, AssignmentRow, ClassDetail, ClassSummary, Flag, Group, LearnerDetail, RosterRow, TutorMessage, assignBody, assignmentChangeBody,
} from "@/domain/contracts";
import { wantsBreaks } from "@/domain/rules/accommodations";
import { startAdvice } from "@/domain/rules/placement";
import { evidenceFor, prerequisiteClosure, routeToGoal, suggestPrerequisite } from "@/domain/rules/routing";
import { PHASE_LABEL } from "@/lib/format";
import { ensureItems } from "../curriculum/registry";
import { getItem, getSkill, miniLessonFor, release } from "../curriculum/release";
import { HttpError } from "../errors";
import type { Database } from "../store/repository";
import type {
  ActivityInterval, Assignment, ClassRoom, FlagRecord, PlacementSnapshot, PresenceRecord, SessionRecord, SkillState, UserRecord,
} from "../store/types";
import { activeMinutes, hash, localDate, newId, nowIso, weekStart } from "../util";
import { addEvent, audit, bumpClass, isMastered, maybeSkillRef, raiseFlag, school, skillRef, skillTitle, userDto } from "./common";
import { STRANDS, assignmentsFor, directRoute, explainRoute, isProbe, progressFor } from "./learning";
import { emit } from "./outbox";
import { presenceFrom, type Signal } from "./presence";

/** Teachers need the roster; school admins may read classes in their school but not act on them. An archived class is closed to both. */
export async function requireClass(db: Database, user: UserRecord, classId: string, access: "read" | "write" = "read"): Promise<ClassRoom> {
  const room = await db.classes.get(classId);
  if (!room || room.schoolId !== user.schoolId) throw new HttpError(404, "That class was not found.");
  if (room.archivedAt) throw new HttpError(404, "This class is archived. Its records are kept, but it is closed.");
  const teaches = user.role === "teacher" && room.teacherIds.includes(user.id);
  if (!teaches && !(access === "read" && user.role === "school_admin")) throw new HttpError(403, "You do not have access to this class.");
  return room;
}

export async function classStudents(db: Database, classId: string): Promise<UserRecord[]> {
  const enrolled = await db.enrollments.list({ classId, endedAt: null });
  const users = await Promise.all([...new Set(enrolled.map((e) => e.studentId))].map((id) => db.users.get(id)));
  return users.filter((u): u is UserRecord => Boolean(u?.active)).sort((a, b) => a.name.localeCompare(b.name));
}

/* ---------- live signals ---------- */

interface Live { student: UserRecord; session: SessionRecord | undefined; presence: PresenceRecord | undefined; signal: Signal }

/** The work a student has open: a started follow-up first, then a lesson, then anything waiting. */
function pickLive(open: SessionRecord[]): SessionRecord | undefined {
  const sorted = [...open].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return sorted.find((s) => s.kind === "retention" && Object.keys(s.answers).length > 0) ?? sorted.find((s) => s.kind !== "retention") ?? sorted[0];
}

async function loadLive(db: Database, student: UserRecord): Promise<Live> {
  const [open, presence] = await Promise.all([db.sessions.list({ studentId: student.id, closed: false }), db.presence.get(student.id)]);
  const session = pickLive(open);
  return { student, session, presence, signal: presenceFrom(presence, Boolean(session && session.phase !== "result")) };
}

/** Where the student was, so an interruption during a check is visible. */
function progressNote(session: SessionRecord): string {
  const label = PHASE_LABEL[session.phase];
  if (session.phase === "check" || session.phase === "retention") return `Last phase: ${label}, ${Object.keys(session.answers).length} of ${session.itemIds.length} answers saved and not submitted.`;
  if (session.phase === "practice") return `Last phase: ${label}, ${session.index} of ${session.practiceTotal} questions done.`;
  if (session.phase === "placement") return `Last phase: ${label}, ${session.observations.length} questions answered.`;
  return `Last phase: ${label}.`;
}

/** Brings idle and offline flags in line with what students are doing now. Takes the flags of these students and returns them as they are afterwards. */
async function reconcileSignals(db: Database, classId: string, live: Live[], flags: FlagRecord[]): Promise<FlagRecord[]> {
  const work: Promise<FlagRecord>[] = [];
  for (const { student, session, signal } of live) {
    for (const type of ["idle", "offline"] as const) {
      const mine = flags.filter((f) => f.studentId === student.id && f.type === type);
      const unresolved = mine.filter((f) => f.status !== "resolved");
      if (signal.presence !== type) {
        for (const flag of unresolved) work.push(db.flags.put({ ...flag, status: "resolved", resolvedAt: nowIso(), note: flag.note ?? "Cleared: the signal ended." }));
        continue;
      }
      if (unresolved.length) continue;
      const since = type === "idle" ? signal.lastActivityAt! : signal.lastSeenAt!;
      // A flag the teacher resolved stays resolved until the student has acted again.
      if (mine.some((f) => f.resolvedAt && (signal.simulated || f.resolvedAt > since))) continue;
      const breaks = wantsBreaks(student.accommodations) ? " Breaks are an approved accommodation for this student." : "";
      work.push(raiseFlag(db, {
        studentId: student.id, classId, assignmentId: session!.assignmentId, type, skillId: session!.skillId,
        reason: (type === "idle"
          ? "No eligible activity for 2 minutes or more while a lesson is open."
          : "The browser stopped responding while a lesson was open. Saved work is kept.") + ` ${progressNote(session!)}${breaks}`,
      }));
    }
  }
  const byId = new Map(flags.map((f) => [f.id, f]));
  for (const flag of await Promise.all(work)) byId.set(flag.id, flag);
  return [...byId.values()];
}

/** Live state plus unresolved flags for a class. */
async function classSignals(db: Database, classId: string, students: UserRecord[]) {
  const [live, flags] = await Promise.all([
    Promise.all(students.map((s) => loadLive(db, s))), Promise.all(students.map((s) => db.flags.list({ studentId: s.id }))),
  ]);
  const inClass = flags.flat().filter((f) => f.classId === classId);
  return { live, flags: (await reconcileSignals(db, classId, live, inClass)).filter((f) => f.status !== "resolved" && f.classId === classId) };
}

/* ---------- flags ---------- */

function flagDto(flag: FlagRecord, student: UserRecord | undefined, states: SkillState[]): Flag {
  const stuck = flag.skillId && (flag.type === "repeated_check_failure" || flag.type === "bank_exhausted");
  const validated = new Set(states.filter((s) => s.studentId === flag.studentId && isMastered(s)).map((s) => s.skillId));
  const suggested = stuck ? suggestPrerequisite(flag.skillId!, release.skills, validated) : null;
  return {
    id: flag.id, type: flag.type, status: flag.status, studentId: flag.studentId, studentName: student?.name ?? "Deleted student",
    title: flag.title, reason: flag.reason, openedAt: flag.openedAt, lastSignalAt: flag.lastSignalAt, skillTitle: skillTitle(flag.skillId), note: flag.note,
    ...(suggested ? { suggestedSkill: maybeSkillRef(suggested), suggestedIsReview: validated.has(suggested) } : {}),
  };
}

const ATTENTION: Flag["type"][] = ["struggle", "repeated_check_failure", "bank_exhausted", "placement_review", "idle", "offline"];
const byAttention = (a: Flag, b: Flag) =>
  Number(a.status === "resolved") - Number(b.status === "resolved") || Number(a.status !== "open") - Number(b.status !== "open") ||
  ATTENTION.indexOf(a.type) - ATTENTION.indexOf(b.type) || b.lastSignalAt.localeCompare(a.lastSignalAt);

/* ---------- class views ---------- */

export async function listClasses(db: Database, user: UserRecord): Promise<ClassSummary[]> {
  const rooms = (await db.classes.list({ schoolId: user.schoolId })).filter((c) => !c.archivedAt && (user.role === "school_admin" || c.teacherIds.includes(user.id)));
  await db.loadRoster(rooms.map((room) => room.id), ["sessions", "presence", "flags"]);
  return Promise.all(rooms.map(async (room) => {
    const students = await classStudents(db, room.id);
    const { flags } = await classSignals(db, room.id, students);
    return { id: room.id, name: room.name, grade: room.grade, period: room.period, studentCount: students.length, openFlags: flags.length };
  }));
}

const goalOf = (assignments: Assignment[]) =>
  assignments.find((a) => a.type === "skill" && a.status === "open") ?? assignments.find((a) => a.type === "skill" && a.status === "done");

export async function classDetail(db: Database, room: ClassRoom): Promise<ClassDetail> {
  const [home, activity] = await Promise.all([
    school(db, room.schoolId), db.activity.list({ classId: room.id }),
    db.loadRoster([room.id], ["sessions", "presence", "flags", "assignments", "skillStates"]),
  ]);
  const students = await classStudents(db, room.id);
  const [{ live, flags }, evidence] = await Promise.all([
    classSignals(db, room.id, students),
    Promise.all(students.map((s) => Promise.all([assignmentsFor(db, s.id), db.skillStates.list({ studentId: s.id })]))),
  ]);
  const monday = weekStart(localDate(new Date(), home.timeZone));
  const byStudent = new Map<string, ActivityInterval[]>(students.map((s) => [s.id, []]));
  for (const interval of activity) byStudent.get(interval.studentId)?.push(interval);
  const roster: RosterRow[] = live.map(({ student, session, signal }, i) => {
    const intervals = byStudent.get(student.id)!;
    const [assignments, states] = evidence[i];
    return {
      studentId: student.id, name: student.name, grade: student.grade ?? room.grade, presence: signal.presence,
      phase: session?.phase ?? null, skillTitle: skillTitle(session?.skillId), goalTitle: skillTitle(goalOf(assignments)?.skillId),
      lastActivityAt: signal.lastActivityAt ?? intervals.map((x) => x.endAt).sort().at(-1) ?? null,
      openFlags: flags.filter((f) => f.studentId === student.id).length, validatedCount: states.filter(isMastered).length,
      activeMinutesThisWeek: activeMinutes(intervals.filter((x) => localDate(x.startAt, home.timeZone) >= monday)),
    };
  });
  const count = (presence: RosterRow["presence"]) => roster.filter((r) => r.presence === presence).length;
  const people = new Map(students.map((s) => [s.id, s]));
  const states = evidence.flatMap(([, rows]) => rows);
  return {
    id: room.id, name: room.name, grade: room.grade, period: room.period, roster,
    flags: flags.map((f) => flagDto(f, people.get(f.studentId), states)).sort(byAttention),
    counts: { working: count("working"), idle: count("idle"), offline: count("offline"), notStarted: count("not_started") },
    skills: release.skills.map((s) => skillRef(s.id)), generatedAt: nowIso(),
  };
}

async function requireStudentIn(db: Database, classId: string, studentId: string): Promise<UserRecord> {
  const [enrolled, student] = await Promise.all([db.enrollments.list({ classId, studentId, endedAt: null }), db.users.get(studentId)]);
  if (!enrolled.length || !student?.active) throw new HttpError(404, "That student is not on this class roster.");
  return student;
}

/* ---------- one learner ---------- */

/** Independent checks and delayed samples, newest first, with the conditions each was taken under. */
function checkHistory(sessions: SessionRecord[]): NonNullable<LearnerDetail["checks"]> {
  return sessions
    .filter((s) => s.skillId && (s.kind === "retention" || (s.kind === "skill" && s.form)) && (s.result || (!s.closed && (s.phase === "check" || Object.keys(s.answers).length > 0))))
    .sort((a, b) => (b.result?.submittedAt ?? b.updatedAt).localeCompare(a.result?.submittedAt ?? a.updatedAt))
    .map((s) => ({
      id: s.id, kind: s.kind === "retention" ? ("retention" as const) : ("check" as const), skillTitle: skillTitle(s.skillId) ?? "Skill",
      standard: getSkill(s.skillId!)?.standard ?? "", form: s.form, submittedAt: s.result?.submittedAt ?? null, score: s.result?.score ?? null,
      answered: Object.keys(s.answers).length, total: s.result?.total ?? s.itemIds.length,
      outcome: s.result && s.result.outcome !== "placed" ? s.result.outcome : null,
      accommodations: s.accommodations, policyVersion: s.result?.policyVersion ?? s.policyVersion, releaseId: s.releaseId,
    }));
}

function describePath(goal: Assignment | undefined, snapshot: PlacementSnapshot | undefined, states: SkillState[]): string | null {
  if (!goal) return null;
  if (goal.status !== "open") return `Goal reached: ${skillTitle(goal.skillId)}.`;
  const observations = snapshot?.observations ?? [];
  const validated = new Set(states.filter(isMastered).map((s) => s.skillId));
  const route = goal.overrideReason ? directRoute(goal.skillId!) : routeToGoal(goal.skillId!, release.skills, validated, observations);
  const evidence = [...new Set(observations.map((o) => o.skillId))].map((skillId) => {
    const mine = observations.filter((o) => o.skillId === skillId);
    return `${mine.filter((o) => o.correct).length} of ${mine.length} on "${skillTitle(skillId) ?? skillId}"`;
  });
  return [
    explainRoute(goal.skillId!, route, goal.overrideReason),
    evidence.length ? `Placement: ${evidence.join(", ")}.` : "No placement evidence yet.",
    route.skippedByProbe.length ? `Skipped on placement evidence without validation: ${route.skippedByProbe.map((id) => skillTitle(id)).join(", ")}.` : "",
  ].filter(Boolean).join(" ");
}

/** Timeline entries that may leave the building on a printed page: learning evidence, no staff notes. */
const SHAREABLE = ["placement_completed", "probe_completed", "check_submitted", "mastery_validated", "mastery_revalidated", "retention_checked", "lesson_started"];

/** `summary` is the printable version: no chat, no flags, no staff notes, and its use is audited as a report. */
export async function learnerDetail(db: Database, user: UserRecord, classId: string, studentId: string, view: "full" | "summary" = "full"): Promise<LearnerDetail> {
  const room = await requireClass(db, user, classId);
  const full = view === "full";
  // Transcripts go to the class teacher only, without safety-restricted messages.
  const withTranscript = full && user.role === "teacher";
  // Read along with the roster check to save a round trip; a student who is not on the roster ends the request here.
  const [student, allFlags, home, assignments, snapshot, states, sessions, events, practice, messages, views] = await Promise.all([
    requireStudentIn(db, classId, studentId), db.flags.list({ studentId }), school(db, room.schoolId), assignmentsFor(db, studentId), db.placements.get(studentId),
    db.skillStates.list({ studentId }), db.sessions.list({ studentId }), db.events.list({ studentId }),
    full ? db.responses.list({ studentId, phase: "practice" }) : [],
    withTranscript ? db.messages.list({ studentId, restricted: false }) : [],
    withTranscript ? db.audit.list({ actorId: user.id, targetUserId: studentId, action: "transcript.viewed" }) : [],
    db.presence.get(studentId), db.enrollments.list({ studentId, endedAt: null }), db.activity.list({ studentId }),
  ]);
  // Answers are shown with the question as it was worded in the release the student worked in.
  const releaseOf = new Map(sessions.map((s) => [s.id, s.releaseId]));
  const [live, dto, progress] = await Promise.all([
    loadLive(db, student), userDto(db, student), progressFor(db, studentId, home.timeZone), ensureItems(db, practice.map((r) => r.itemId), full ? [...releaseOf.values()] : []),
  ]);
  const flags = (await reconcileSignals(db, classId, [live], allFlags.filter((f) => f.classId === classId))).filter((f) => f.classId === classId);
  const goal = goalOf(assignments);

  if (messages.length) {
    const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
    if (!views.some((a) => a.at > hourAgo)) await audit(db, user, room.schoolId, "transcript.viewed", "Tutor transcript", studentId);
  }
  if (!full) await audit(db, user, room.schoolId, "report.learner_summary", "Printable learner summary", studentId);

  const today = localDate(new Date(), home.timeZone);
  return {
    student: dto,
    presence: live.signal.presence,
    currentPhase: live.session?.phase ?? null,
    pathReason: describePath(goal, snapshot, states),
    goal: maybeSkillRef(goal?.skillId),
    placement: STRANDS.map((strand) => {
      const estimate = snapshot?.estimates.find((e) => e.strand === strand);
      const row = { band: estimate?.band ?? null, confidence: estimate?.confidence ?? ("unknown" as const), observations: estimate?.observations ?? 0 };
      return { strand, ...row, advice: startAdvice(row) };
    }),
    skills: progress.skills,
    timeline: events
      .filter((e) => full || SHAREABLE.includes(e.type))
      .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 60)
      .map((e) => ({ id: e.id, at: e.at, type: e.type, label: e.label, detail: e.detail })),
    transcript: messages
      .sort((a, b) => a.at.localeCompare(b.at))
      .map((m): TutorMessage => ({ id: m.id, role: m.role, text: m.text, at: m.at, ...(m.source ? { source: m.source } : {}) })),
    flags: full ? flags.map((f) => flagDto(f, student, states)).sort(byAttention) : [],
    accommodations: student.accommodations,
    checks: checkHistory(sessions),
    ...(full ? {
      overrideReason: goal?.status === "open" ? goal.overrideReason : null,
      assignments: assignments.filter((a) => a.status === "open").map((a) => assignmentDto(a, student.name, today)),
      recentAnswers: practice.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 12).flatMap((r) => {
        const item = getItem(r.itemId, releaseOf.get(r.sessionId));
        if (!item) return [];
        return [{
          id: r.id, at: r.at, skillTitle: skillTitle(r.skillId) ?? "Skill", prompt: item.prompt, correct: r.correct,
          answer: r.unsure || !r.answer ? "Not sure" : item.choices?.find((c) => c.id === r.answer)?.label ?? r.answer,
          mistake: r.misconception ? release.misconceptionLabels[r.misconception] ?? null : null,
        }];
      }),
    } : {}),
  };
}

/* ---------- assignments ---------- */

const assignmentDto = (a: Assignment, studentName: string, today: string): AssignmentRow => ({
  id: a.id, studentId: a.studentId, studentName, type: a.type, skill: maybeSkillRef(a.skillId), dueDate: a.dueDate, createdAt: a.createdAt,
  overrideReason: a.overrideReason, overdue: Boolean(a.dueDate && a.dueDate.slice(0, 10) < today),
});

export async function openAssignments(db: Database, room: ClassRoom): Promise<AssignmentRow[]> {
  const [open, students, home] = await Promise.all([db.assignments.list({ classId: room.id, status: "open" }), db.loadRoster([room.id], []).then(() => classStudents(db, room.id)), school(db, room.schoolId)]);
  const names = new Map(students.map((s) => [s.id, s.name]));
  const today = localDate(new Date(), home.timeZone);
  return open
    .filter((a) => names.has(a.studentId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || names.get(a.studentId)!.localeCompare(names.get(b.studentId)!))
    .map((a) => assignmentDto(a, names.get(a.studentId)!, today));
}

/** Due dates are calendar days in the school's time zone. */
function checkedDueDate(value: string | null | undefined, today: string): string | null {
  if (!value) return null;
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00Z`) : null;
  if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) throw new HttpError(400, "Enter a valid due date.");
  if (value < today) throw new HttpError(400, "Choose a due date of today or later.");
  return value;
}

const unfinishedLesson = (s: SessionRecord) => s.kind === "skill" && ["instruction", "practice", "corrective"].includes(s.phase);
const unfinishedPlacement = (s: SessionRecord) => s.kind === "placement" && !s.result;

export async function assign(db: Database, user: UserRecord, classId: string, body: z.infer<typeof assignBody>): Promise<AssignResult> {
  const room = await requireClass(db, user, classId, "write");
  const key = `${user.id}:${body.idempotencyKey}`;
  const studentIds = [...new Set(body.studentIds)].sort();
  const payload = String(hash(JSON.stringify([classId, body.type, body.skillId ?? null, studentIds, body.dueDate ?? null, body.overrideReason ?? null])));
  const [previous, home, students] = await Promise.all([
    db.idempotency.get(key), school(db, room.schoolId),
    db.loadRoster([classId], ["sessions", "assignments", "skillStates", "placements"]).then(() => classStudents(db, classId)),
  ]);
  if (previous) {
    if (previous.hash !== payload) throw new HttpError(409, "This request key was already used for a different assignment.");
    return { assignmentId: previous.assignmentId, assigned: previous.assigned, replayed: true };
  }
  const skillId = body.type === "skill" ? body.skillId ?? null : null;
  if (body.type === "skill" && !(skillId && getSkill(skillId))) throw new HttpError(400, "Choose a skill from the current curriculum.");
  const dueDate = checkedDueDate(body.dueDate, localDate(new Date(), home.timeZone));
  const roster = new Map(students.map((s) => [s.id, s]));
  if (studentIds.some((id) => !roster.has(id))) throw new HttpError(403, "Every student must be on this class roster.");

  const batch = newId("asg");
  const label = skillId ? skillTitle(skillId)! : "Placement check";
  const overrideReason = skillId ? body.overrideReason?.trim() || null : null;
  const at = nowIso();
  const outcomes = await Promise.all(studentIds.map(async (studentId): Promise<{ assigned: boolean; note?: string }> => {
    const name = roster.get(studentId)!.name;
    const [sessions, open, states, snapshot] = await Promise.all([
      db.sessions.list({ studentId, closed: false }), db.assignments.list({ studentId, type: body.type, status: "open" }),
      db.skillStates.list({ studentId }), db.placements.get(studentId),
    ]);
    // A placement already under way carries on rather than starting over.
    if (!skillId && sessions.some((s) => unfinishedPlacement(s) && !isProbe(s) && s.observations.length > 0)) {
      return { assigned: false, note: `${name} already has a placement check in progress, so it carries on.` };
    }
    const validated = new Set(states.filter(isMastered).map((s) => s.skillId));
    const already = Boolean(skillId && validated.has(skillId) && !overrideReason);
    if (already) return { assigned: false, note: `${name} has already validated this skill. To set a review, start at this skill and give a reason.` };

    // A prerequisite is worked first and the original goal resumes after it. Anything else replaces the goal.
    const replaced = open.filter((a) => !(skillId && a.skillId && prerequisiteClosure(a.skillId, release.skills).some((s) => s.id === skillId)));
    const id = `${batch}:${studentId}`;
    const route = skillId ? (overrideReason ? directRoute(skillId) : routeToGoal(skillId, release.skills, validated, snapshot?.observations ?? [])) : null;
    // Unfinished lessons are replaced, except one that already teaches the next skill. A check in progress or a waiting result is left intact.
    // Only one can carry on: a review of this skill may be open beside its lesson, and an assignment has one open session.
    const kept = route && sessions.filter((s) => unfinishedLesson(s) && s.skillId === route.skillId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    const changed = sessions.flatMap((session): SessionRecord[] => {
      if (route && session === kept) {
        return [{ ...session, assignmentId: id, goalSkillId: skillId, queuedPrerequisite: route.queuedPrerequisite, routeReason: explainRoute(skillId!, route, overrideReason), updatedAt: at }];
      }
      return unfinishedLesson(session) || (unfinishedPlacement(session) && (!skillId || isProbe(session))) ? [{ ...session, closed: true, updatedAt: at }] : [];
    });
    await db.assignments.put({
      id, classId, studentId, type: body.type, skillId, dueDate, overrideReason, createdBy: user.id, createdAt: at, status: "open",
    });
    await Promise.all([
      ...replaced.map((a) => db.assignments.put({ ...a, status: "superseded" })),
      ...changed.map((s) => db.sessions.put(s)),
      // The reason itself stays on the assignment, which only staff can read.
      addEvent(db, studentId, classId, "assigned", `Assigned: ${label}`, `Set by ${user.name}.${overrideReason ? " Starts at this skill by teacher choice. No mastery is granted." : ""}`),
    ]);
    return { assigned: true, ...(open.length > replaced.length ? { note: `${name} works on this first, then returns to the current goal.` } : {}) };
  }));
  const assigned = outcomes.filter((o) => o.assigned).length;
  const notes = outcomes.flatMap((o) => o.note ?? []);
  await Promise.all([
    db.idempotency.put({ id: key, hash: payload, assignmentId: batch, assigned }),
    audit(db, user, room.schoolId, "assignment.created", `${label} for ${assigned} student(s) in ${room.name}${overrideReason ? ", with a start override" : ""}`),
    emit(db, { schoolId: room.schoolId, type: skillId ? "skill_assigned" : "placement_assigned", actorId: user.id, payload: { assignmentId: batch, classId, skillId, students: assigned, override: Boolean(overrideReason) } }),
    bumpClass(db, classId),
  ]);
  return { assignmentId: batch, assigned, replayed: false, ...(notes.length ? { notes } : {}) };
}

/** Cancels open assignments or moves their due date. Finished and replaced ones are left alone, so a repeat is harmless. */
export async function changeAssignments(db: Database, user: UserRecord, classId: string, body: z.infer<typeof assignmentChangeBody>): Promise<{ changed: number }> {
  const room = await requireClass(db, user, classId, "write");
  const [rows, home] = await Promise.all([Promise.all([...new Set(body.assignmentIds)].map((id) => db.assignments.get(id))), school(db, room.schoolId)]);
  if (rows.some((a) => a?.classId !== room.id)) throw new HttpError(404, "One of those assignments was not found in this class.");
  const dueDate = body.action === "due_date" ? checkedDueDate(body.dueDate, localDate(new Date(), home.timeZone)) : null;
  const open = (rows as Assignment[]).filter((a) => a.status === "open");
  const at = nowIso();
  await Promise.all(open.map(async (a) => {
    const label = skillTitle(a.skillId) ?? "Placement check";
    if (body.action === "due_date") {
      await Promise.all([
        db.assignments.put({ ...a, dueDate }),
        addEvent(db, a.studentId, classId, "assignment_changed", `Due date changed: ${label}`, dueDate ? `Now due ${dueDate}. Set by ${user.name}.` : `Due date removed by ${user.name}.`),
      ]);
      return;
    }
    // A check in progress can still be finished; saved answers and results are never removed.
    const sessions = (await db.sessions.list({ studentId: a.studentId, assignmentId: a.id, closed: false })).filter((s) => unfinishedLesson(s) || unfinishedPlacement(s));
    await Promise.all([
      db.assignments.put({ ...a, status: "superseded" }),
      ...sessions.map((s) => db.sessions.put({ ...s, closed: true, updatedAt: at })),
      addEvent(db, a.studentId, classId, "assignment_cancelled", `Cancelled: ${label}`, `Cancelled by ${user.name}. Earlier work is kept.`),
    ]);
  }));
  if (open.length) {
    await Promise.all([
      audit(db, user, room.schoolId, body.action === "cancel" ? "assignment.cancelled" : "assignment.changed", `${open.length} assignment(s) in ${room.name}`),
      emit(db, { schoolId: room.schoolId, type: body.action === "cancel" ? "assignment_cancelled" : "assignment_changed", actorId: user.id, payload: { classId, assignments: open.length } }),
      bumpClass(db, classId),
    ]);
  }
  return { changed: open.length };
}

export async function actOnFlag(db: Database, user: UserRecord, flagId: string, action: "acknowledge" | "resolve", note?: string): Promise<Flag> {
  const flag = await db.flags.get(flagId);
  if (!flag) throw new HttpError(404, "That flag was not found.");
  const room = await requireClass(db, user, flag.classId, "write");
  const [student, states] = await Promise.all([requireStudentIn(db, flag.classId, flag.studentId), db.skillStates.list({ studentId: flag.studentId })]);
  if (flag.status === "resolved") {
    if (action === "resolve") return flagDto(flag, student, states);
    throw new HttpError(409, "This flag is already resolved.");
  }
  const next: FlagRecord = {
    ...flag, status: action === "resolve" ? "resolved" : "acknowledged", note: note?.trim() || flag.note,
    resolvedAt: action === "resolve" ? nowIso() : null,
  };
  await Promise.all([
    db.flags.put(next),
    action === "resolve" && flag.type === "struggle" && db.streaks.put({ id: flag.studentId, count: 0, requestIds: [] }),
    addEvent(db, flag.studentId, flag.classId, `flag_${next.status}`, `${next.status === "resolved" ? "Resolved" : "Acknowledged"}: ${flag.title}`, note?.trim() || `By ${user.name}.`),
    audit(db, user, room.schoolId, `flag.${next.status}`, flag.title, flag.studentId),
    emit(db, { schoolId: room.schoolId, type: `flag_${next.status}`, actorId: user.id, subjectId: flag.studentId, payload: { flagId, flagType: flag.type } }),
    bumpClass(db, flag.classId),
  ]);
  return flagDto(next, student, states);
}

/** Students who share an unmet skill. Only skills with two or more students are suggested. */
export async function groups(db: Database, classId: string): Promise<Group[]> {
  await db.loadRoster([classId], ["assignments", "skillStates", "placements"]);
  const students = await classStudents(db, classId);
  const needs = await Promise.all(students.map(async (student) => {
    const [assignments, states, snapshot] = await Promise.all([
      assignmentsFor(db, student.id), db.skillStates.list({ studentId: student.id }), db.placements.get(student.id),
    ]);
    const goal = assignments.find((a) => a.type === "skill" && a.status === "open");
    if (!goal) return null;
    const observations = snapshot?.observations ?? [];
    const route = goal.overrideReason ? directRoute(goal.skillId!) : routeToGoal(goal.skillId!, release.skills, new Set(states.filter(isMastered).map((s) => s.skillId)), observations);
    const state = states.find((s) => s.skillId === route.skillId);
    // Missing evidence is not a shared need.
    const unknown = route.queuedPrerequisite && !state && evidenceFor(route.skillId, observations) === "weak";
    return unknown || (state && isMastered(state)) ? null : { student, skillId: route.skillId };
  }));
  const bySkill = new Map<string, UserRecord[]>();
  for (const need of needs) if (need) bySkill.set(need.skillId, [...(bySkill.get(need.skillId) ?? []), need.student]);
  const shared = [...bySkill].filter(([, members]) => members.length >= 2);
  const out = await Promise.all(shared.map(async ([skillId, members]): Promise<Group> => {
    const holders = new Map<string, number>();
    for (const responses of await Promise.all(members.map((s) => db.responses.list({ studentId: s.id, skillId })))) {
      for (const code of new Set(responses.flatMap((r) => r.misconception ?? []))) holders.set(code, (holders.get(code) ?? 0) + 1);
    }
    const common = [...holders].filter(([, count]) => count >= 2).sort((a, b) => b[1] - a[1])[0];
    return {
      skill: skillRef(skillId), students: members.map((s) => ({ id: s.id, name: s.name })),
      sharedMisconception: common ? release.misconceptionLabels[common[0]] ?? null : null,
      miniLesson: miniLessonFor(skillId),
    };
  }));
  return out.sort((a, b) => b.students.length - a.students.length);
}
