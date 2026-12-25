/** The student learning loop: today, placement, lesson, guided practice, independent check, result, corrective, retention. */
import type { z } from "zod";
import type { Progress, RespondResult, Session, Today, respondBody } from "@/domain/contracts";
import { POLICY, type SessionPhase } from "@/domain/enums";
import type { Item } from "@/domain/curriculum";
import { isCorrect, isWellFormed, misconceptionFor } from "@/domain/rules/answers";
import { pickForm, retentionWindow, scoreCheck, scoreRetention } from "@/domain/rules/assessment";
import { PROBE_MAX, estimateBand, isAmbiguous, nextPlacementStep, nextProbeItem, type Observation, type PlacementItem } from "@/domain/rules/placement";
import { FORMS } from "@/domain/rules/publish";
import { openPrerequisites, prerequisiteClosure, routeToGoal, suggestPrerequisite, type Route } from "@/domain/rules/routing";
import { recordPracticeAnswer } from "@/domain/rules/signals";
import { ensureReleases, loadedRelease, type LoadedRelease } from "../curriculum/registry";
import { getItem, getSkill, release, skillItems } from "../curriculum/release";
import { HttpError } from "../errors";
import type { Database } from "../store/repository";
import type { Assignment, ClassRoom, MessageRecord, SessionRecord, SessionResult, SkillState, UserRecord } from "../store/types";
import { activeMinutes, hash, localDate, newId, nowIso, weekStart } from "../util";
import {
  STRUGGLE_STREAK, activeRooms, addEvent, bumpClass, isMastered, maybeSkillRef, raiseFlag, resolveFlags, school, shortName, skillRef,
  skillState, skillTitle, stateId,
} from "./common";
import { emit } from "./outbox";
import { touchPresence } from "./presence";

export const PRACTICE_REQUIRED = 5;
export const CORRECTIVE_REQUIRED = 3;
const MAX_TRIES = 3;
export const STRANDS = [...new Set([...release.skills].sort((a, b) => a.order - b.order).map((s) => s.strand))];

const banks = new WeakMap<LoadedRelease, (PlacementItem & Item)[]>();
/** A placement or probe draws every question from the release it started in. */
function placementBank(releaseId?: string): (PlacementItem & Item)[] {
  const from = loadedRelease(releaseId) ?? loadedRelease()!;
  let bank = banks.get(from);
  if (!bank) banks.set(from, (bank = from.release.items.filter((i) => i.pool === "placement").map((i) => ({ ...i, strand: from.skills.get(i.skillId)!.strand }))));
  return bank;
}

const NO_CLASS = "You are not in an active class. Ask your teacher.";

/** A short prerequisite check shares the placement flow. Unlike placement it works toward one goal. */
export const isProbe = (s: Pick<SessionRecord, "kind" | "goalSkillId">) => s.kind === "placement" && s.goalSkillId !== null;

/* ---------- lookups ---------- */

export async function studentClassId(db: Database, studentId: string): Promise<string> {
  const room = (await activeRooms(db, studentId))[0];
  if (!room) throw new HttpError(403, NO_CLASS);
  return room.id;
}

export async function assignmentsFor(db: Database, studentId: string): Promise<Assignment[]> {
  return (await db.assignments.list({ studentId })).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

async function openSessions(db: Database, studentId: string) {
  return (await db.sessions.list({ studentId, closed: false })).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function validatedSkills(db: Database, studentId: string): Promise<Set<string>> {
  return new Set((await db.skillStates.list({ studentId })).filter(isMastered).map((s) => s.skillId));
}

export async function routeFor(db: Database, studentId: string, goalId: string): Promise<Route> {
  const [snapshot, validated] = await Promise.all([db.placements.get(studentId), validatedSkills(db, studentId)]);
  return routeToGoal(goalId, release.skills, validated, snapshot?.observations ?? []);
}

/** Families the learner has been shown in independent or practice work for a skill. */
async function seenFamilies(db: Database, studentId: string, skillId: string): Promise<Set<string>> {
  const seen = new Set<string>();
  const [sessions, responses] = await Promise.all([db.sessions.list({ studentId, skillId }), db.responses.list({ studentId, skillId })]);
  await ensureReleases(db, sessions.map((s) => s.releaseId));
  for (const session of sessions) {
    if (session.phase === "practice" || session.phase === "corrective") continue;
    for (const id of session.itemIds) {
      const item = getItem(id, session.releaseId);
      if (item) seen.add(item.family);
    }
  }
  for (const response of responses) seen.add(response.family);
  return seen;
}

async function availableForm(db: Database, studentId: string, skillId: string): Promise<{ form: string; itemIds: string[]; releaseId: string } | null> {
  const seen = await seenFamilies(db, studentId, skillId);
  // Nothing is awaited from here on, so the items and the release id belong together.
  const items = skillItems(skillId, "check");
  // A form that lost a question to retirement is not given until a new release completes it.
  const forms = FORMS.map((form) => ({ form, families: items.filter((i) => i.form === form).map((i) => i.family) })).filter((f) => f.families.length === POLICY.checkLength);
  const form = forms.length ? pickForm(forms, seen, hash(studentId) % forms.length) : null;
  return form && { form, itemIds: items.filter((i) => i.form === form).map((i) => i.id), releaseId: release.id };
}

/** The delayed sample, or null when the learner has already met too many of its question families. */
async function followUpItems(db: Database, studentId: string, skillId: string): Promise<{ itemIds: string[]; releaseId: string } | null> {
  const seen = await seenFamilies(db, studentId, skillId);
  const fresh = skillItems(skillId, "retention").filter((i) => !seen.has(i.family)).slice(0, POLICY.retentionLength);
  return fresh.length === POLICY.retentionLength ? { itemIds: fresh.map((i) => i.id), releaseId: release.id } : null;
}

const bankExhausted = (db: Database, studentId: string, classId: string, assignmentId: string | null, skillId: string, what: string) =>
  raiseFlag(db, {
    studentId, classId, assignmentId, skillId, type: "bank_exhausted",
    reason: `No unused ${what} questions remain for ${skillTitle(skillId)}. Review this student's work and decide the next step.`,
  });

/* ---------- session creation ---------- */

function newSession(input: Pick<SessionRecord, "studentId" | "classId" | "assignmentId" | "kind" | "phase"> & Partial<SessionRecord>, user: UserRecord): SessionRecord {
  const at = nowIso();
  return {
    id: newId("ses"), skillId: null, goalSkillId: null, routeReason: null, queuedPrerequisite: false, itemIds: [], form: null,
    index: 0, tries: 0, practiceTotal: PRACTICE_REQUIRED, answers: {}, unsure: [], observations: [], total: 0, revision: 1,
    requests: {}, hintsServed: {}, result: null, closed: false, nextSessionId: null, releaseId: release.id,
    policyVersion: POLICY.version, accommodations: user.accommodations, createdAt: at, updatedAt: at, ...input,
  };
}

/** Skills on the way to the learner's goal, so placement gathers evidence the route will use. */
async function placementFocus(db: Database, studentId: string): Promise<Set<string>> {
  const goal = (await assignmentsFor(db, studentId)).find((a) => a.status === "open" && a.type === "skill")?.skillId;
  return new Set(goal ? [goal, ...prerequisiteClosure(goal, release.skills).map((s) => s.id)] : []);
}

async function createPlacementSession(db: Database, user: UserRecord, assignment: Assignment, classId: string) {
  const focus = await placementFocus(db, user.id);
  const step = nextPlacementStep(placementBank(), [], user.grade ?? 6, focus);
  return db.sessions.put(newSession({
    studentId: user.id, classId, assignmentId: assignment.id, kind: "placement", phase: "placement",
    itemIds: step.item ? [step.item.id] : [], total: step.total,
  }, user));
}

function practiceSequence(skillId: string, offset: number, count: number): string[] {
  const items = skillItems(skillId, "practice");
  return Array.from({ length: count }, (_, i) => items[(offset + i) % items.length].id);
}

async function createSkillSession(
  db: Database, user: UserRecord,
  input: { classId: string; assignmentId: string | null; skillId: string; goalSkillId: string; routeReason: string; queued: boolean; corrective?: boolean },
) {
  const [state, earlier] = await Promise.all([skillState(db, user.id, input.skillId), db.sessions.list({ studentId: user.id, skillId: input.skillId })]);
  if (state.status === "not_started") await db.skillStates.put({ ...state, status: "in_progress" });
  const count = input.corrective ? CORRECTIVE_REQUIRED : PRACTICE_REQUIRED;
  const offset = input.corrective ? PRACTICE_REQUIRED + Math.max(0, earlier.length - 1) * CORRECTIVE_REQUIRED : 0;
  return db.sessions.put(newSession({
    studentId: user.id, classId: input.classId, assignmentId: input.assignmentId, kind: "skill",
    phase: input.corrective ? "corrective" : "instruction", skillId: input.skillId, goalSkillId: input.goalSkillId,
    routeReason: input.routeReason, queuedPrerequisite: input.queued, itemIds: practiceSequence(input.skillId, offset, count),
    practiceTotal: count, total: count,
  }, user));
}

/** Plain-language account of why this skill comes next. Read by students and teachers, so no private notes and no "your". */
export function explainRoute(goalId: string, route: Route, override: string | null) {
  if (override) return `The teacher set ${shortName(goalId)} as the starting point.`;
  if (!route.queuedPrerequisite) return `The teacher set ${shortName(goalId)} as the goal.`;
  return `Build ${shortName(route.skillId)} before starting ${shortName(goalId)}.`;
}

export const directRoute = (skillId: string): Route => ({ skillId, queuedPrerequisite: false, skippedByProbe: [] });

/** Skills whose delayed sample was missed, or whose later check was not passed, get a review before new work. */
async function createReview(db: Database, user: UserRecord, states: SkillState[], open: Assignment[], classId: string) {
  const due = states.filter((s) => s.status === "review_due").sort((a, b) => (a.retentionDueAt ?? "").localeCompare(b.retentionDueAt ?? ""));
  const forms = await Promise.all(due.map((s) => availableForm(db, user.id, s.skillId)));
  const next = due.find((_, i) => forms[i]);
  if (!next) return null;
  return createSkillSession(db, user, {
    classId, assignmentId: open.find((a) => a.skillId === next.skillId)?.id ?? null, skillId: next.skillId, goalSkillId: next.skillId,
    routeReason: `A quick review of ${shortName(next.skillId)} comes next.`, queued: false, corrective: true,
  });
}

/** Creates the next thing this student should do, or returns null when nothing remains. */
async function createNext(db: Database, user: UserRecord, rooms: ClassRoom[]): Promise<SessionRecord | null> {
  const [assignments, states, snapshot] = await Promise.all([
    assignmentsFor(db, user.id), db.skillStates.list({ studentId: user.id }), db.placements.get(user.id),
  ]);
  const open = assignments.filter((a) => a.status === "open");
  // Work set in a class the student has left carries on in the current one.
  const home = (classId: string) => rooms.find((r) => r.id === classId)?.id ?? rooms[0].id;
  const placement = open.find((a) => a.type === "placement");
  if (placement) return createPlacementSession(db, user, placement, home(placement.classId));
  const review = await createReview(db, user, states, open, rooms[0].id);
  if (review) return review;

  const validated = new Set(states.filter(isMastered).map((s) => s.skillId));
  const observations = snapshot?.observations ?? [];
  for (const assignment of open.filter((a) => a.type === "skill")) {
    const goal = assignment.skillId!;
    // Starting at an already validated skill is a review the teacher asked for; it ends with a new passed check.
    const again = validated.has(goal);
    if (again && !assignment.overrideReason) {
      await db.assignments.put({ ...assignment, status: "done" });
      continue;
    }
    const classId = home(assignment.classId);
    const route = assignment.overrideReason ? directRoute(goal) : routeToGoal(goal, release.skills, validated, observations);
    const retry = again || (states.find((s) => s.skillId === route.skillId)?.failedChecks ?? 0) > 0;
    // Practice-only work has been given already; wait for the teacher once every check form is used.
    if (retry && !(await availableForm(db, user.id, route.skillId))) continue;
    if (route.queuedPrerequisite && !retry) {
      const item = nextProbeItem(openPrerequisites(goal, release.skills, validated), placementBank(), observations, []);
      if (item) {
        return db.sessions.put(newSession({
          studentId: user.id, classId, assignmentId: assignment.id, kind: "placement", phase: "placement", goalSkillId: goal, itemIds: [item.id], total: PROBE_MAX,
          routeReason: `A few questions show where to start on the way to ${shortName(goal)}.`,
        }, user));
      }
    }
    const reason = explainRoute(goal, route, assignment.overrideReason);
    await addEvent(db, user.id, classId, "path_decided", `Next skill: ${skillTitle(route.skillId)}`, `${reason} Release ${release.id}, policy ${POLICY.version}.`);
    return createSkillSession(db, user, {
      classId, assignmentId: assignment.id, skillId: route.skillId, goalSkillId: goal, routeReason: reason, queued: route.queuedPrerequisite, corrective: retry,
    });
  }
  return null;
}

/** Opens the delayed sample for the skill that has waited longest. Also used by the background worker. */
export async function retentionSession(db: Database, user: UserRecord): Promise<SessionRecord | null> {
  const [states, sessions, rooms] = await Promise.all([
    db.skillStates.list({ studentId: user.id }), db.sessions.list({ studentId: user.id, kind: "retention", closed: false }), activeRooms(db, user.id),
  ]);
  const due = states
    .filter((s) => s.status === "validated" && s.retentionDueAt && Date.parse(s.retentionDueAt) <= Date.now())
    .sort((a, b) => a.retentionDueAt!.localeCompare(b.retentionDueAt!));
  if (!due.length || !rooms.length) return null;
  const existing = due.map((state) => sessions.find((s) => s.skillId === state.skillId)).find(Boolean);
  if (existing) return existing;
  const candidates = await Promise.all(due.map((state) => followUpItems(db, user.id, state.skillId)));
  for (const [i, state] of due.entries()) {
    const sample = candidates[i];
    if (!sample) {
      await bankExhausted(db, user.id, rooms[0].id, null, state.skillId, "follow-up");
      await db.skillStates.put({ ...state, retentionDueAt: null, retentionClosesAt: null });
      continue;
    }
    return db.sessions.put(newSession({
      studentId: user.id, classId: rooms[0].id, assignmentId: null, kind: "retention", phase: "retention", skillId: state.skillId,
      goalSkillId: state.skillId, ...sample, total: sample.itemIds.length,
    }, user));
  }
  return null;
}

const inProgressAssessment = (s: SessionRecord) => (s.phase === "check" || s.phase === "retention") && Object.keys(s.answers).length > 0;

/** The one session the student should see now. */
export async function currentSession(db: Database, user: UserRecord, rooms: ClassRoom[]): Promise<SessionRecord | null> {
  const open = await openSessions(db, user.id);
  return (
    open.find((s) => s.phase === "result") ??
    open.find(inProgressAssessment) ??
    (await retentionSession(db, user)) ??
    open.find((s) => s.kind !== "retention") ??
    (await createNext(db, user, rooms))
  );
}

/* ---------- serialization ---------- */

const studentItem = (id: string, releaseId: string) => {
  const item = getItem(id, releaseId)!;
  return { id: item.id, prompt: item.prompt, responseType: item.responseType, ...(item.choices ? { choices: item.choices } : {}) };
};

/**
 * Restricted messages are left out: whoever holds the student's PIN or sits at the same computer later must not find them.
 * `reveal` is for the answer to the tutor request that wrote them: the approved reply, and with `own` what was just typed too.
 */
export async function toSession(db: Database, record: SessionRecord, reveal?: { requestId: string; own: boolean }): Promise<Session> {
  // A replaced or finished session without a result has nothing left to show.
  const phase: SessionPhase = record.closed && !record.result ? "complete" : record.phase;
  await ensureReleases(db, [record.releaseId]);
  const skill = record.skillId ? getSkill(record.skillId, record.releaseId)! : null;
  const learning = !record.closed && (phase === "instruction" || phase === "practice" || phase === "corrective");
  const assessment = phase === "check" || phase === "retention";
  const itemId = phase === "placement" ? record.itemIds.at(-1) : phase === "practice" && record.index < record.practiceTotal ? record.itemIds[record.index] : undefined;
  const practised = phase === "practice" && record.index >= record.practiceTotal;
  const [transcript, form] = await Promise.all([
    db.messages.list({ sessionId: record.id }), practised ? availableForm(db, record.studentId, record.skillId!) : null,
  ]);
  const shown = (m: MessageRecord) => !m.restricted || (reveal !== undefined && m.requestId === reveal.requestId && (m.role === "tutor" || reveal.own));
  const messages = transcript.filter(shown).sort((a, b) => a.at.localeCompare(b.at));
  const position =
    phase === "placement" ? record.observations.length : assessment ? Object.keys(record.answers).length : phase === "result" ? record.result?.total ?? 0 : record.index;
  return {
    id: record.id,
    phase,
    revision: record.revision,
    skill: record.skillId ? skillRef(record.skillId) : null,
    objective: skill && phase !== "complete" ? skill.objective : null,
    lesson: learning && skill ? skill.lesson : null,
    item: itemId ? studentItem(itemId, record.releaseId) : null,
    items: assessment ? record.itemIds.map((id) => studentItem(id, record.releaseId)) : [],
    answers: record.answers,
    position,
    total: assessment ? record.itemIds.length : phase === "result" ? record.result?.total ?? 0 : record.total,
    tutorAllowed: learning,
    transcript: messages.map((m) => ({ id: m.id, role: m.role, text: m.text, at: m.at, ...(m.source ? { source: m.source } : {}) })),
    accommodations: record.accommodations,
    ...(practised ? { checkAvailable: form !== null } : {}),
    ...(isProbe(record) ? { probe: true } : {}),
    result: phase === "result" ? record.result : null,
  };
}

const completeView = async (db: Database, record: SessionRecord): Promise<Session> => ({
  ...(await toSession(db, record)), phase: "complete", objective: null, lesson: null, item: null, items: [], tutorAllowed: false, result: null,
});

export async function ownSession(db: Database, user: UserRecord, id: string): Promise<SessionRecord> {
  const [record, rooms] = await Promise.all([db.sessions.get(id), activeRooms(db, user.id)]);
  if (!record || record.studentId !== user.id) throw new HttpError(404, "That session was not found.");
  if (!rooms.length) throw new HttpError(403, NO_CLASS);
  // Everything about this session is read from the release it was started in, whatever has been published since.
  await ensureReleases(db, [record.releaseId]);
  // Open work follows a student who changes class.
  return record.closed || rooms.some((r) => r.id === record.classId) ? record : { ...record, classId: rooms[0].id };
}

export async function getSession(db: Database, user: UserRecord, id: string): Promise<Session> {
  const record = await ownSession(db, user, id);
  if (!record.closed) await touchPresence(db, user.id, record.classId, false);
  return toSession(db, record);
}

/* ---------- today & progress ---------- */

const dayIn = (iso: string, timeZone: string) => new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", timeZone }).format(new Date(iso));

export async function today(db: Database, user: UserRecord): Promise<Today> {
  const rooms = await activeRooms(db, user.id);
  const nothing = { sessionId: null, phase: null, skill: null, goalSkill: null, actionLabel: null, queuedPrerequisite: false, dueDate: null };
  if (!rooms.length) return { ...nothing, state: "no_assignment", reason: `${NO_CLASS} Your earlier work is kept.` };
  const record = await currentSession(db, user, rooms);
  const assignments = await assignmentsFor(db, user.id);
  if (!record) {
    const [states, home] = await Promise.all([db.skillStates.list({ studentId: user.id }), school(db, user.schoolId)]);
    const waiting = assignments.some((a) => a.status === "open" && a.type === "skill");
    const finished = waiting || assignments.some((a) => a.status === "done") || states.some(isMastered);
    const followUp = states.filter((s) => s.status === "validated" && s.retentionDueAt).map((s) => s.retentionDueAt!).sort()[0];
    return {
      ...nothing, state: finished ? "all_done" : "no_assignment",
      reason: (waiting
        ? "Your practice is saved. Your teacher will check in before your next independent check."
        : finished ? "You have finished your assigned work. Your teacher will set what comes next." : "Nothing is assigned yet. Check with your teacher.") +
        (followUp ? ` Your next follow-up opens on ${dayIn(followUp, home.timeZone)}.` : ""),
    };
  }
  const goalId = record.goalSkillId ?? assignments.find((a) => a.status === "open" && a.type === "skill")?.skillId ?? null;
  const assignment = assignments.find((a) => a.id === record.assignmentId);
  const name = skillTitle(record.skillId);
  const [state, reason, actionLabel]: [Today["state"], string, string] = (() => {
    const queued = record.queuedPrerequisite ? record.routeReason : null;
    switch (record.phase) {
      case "placement":
        if (isProbe(record)) return [record.observations.length ? "resume" : "placement_new", record.routeReason!, record.observations.length ? "Continue" : "Start"];
        return record.observations.length
          ? ["resume", "Your placement check is saved. Continue where you stopped.", "Continue placement"]
          : ["placement_new", "A short placement check finds the right place to start. Choosing \"I'm not sure\" is fine.", "Start placement"];
      case "result":
        return ["result", record.kind === "placement" ? "Your starting point is ready." : `Your result for ${name} is ready.`, "See result"];
      case "retention":
        return Object.keys(record.answers).length
          ? ["resume", `Finish your follow-up on ${name}.`, "Continue follow-up"]
          : ["retention_due", `A ${record.itemIds.length}-question follow-up on ${name} is due.`, "Start follow-up"];
      case "corrective":
        return ["corrective", queued ?? `A short review of ${name} comes before a new check.`, "Start review"];
      case "check":
        return Object.keys(record.answers).length
          ? ["resume", `Your check on ${name} is saved. Finish it when you are ready.`, "Continue check"]
          : ["ready_for_check", "Show what you can do on your own.", "Start check"];
      case "practice":
        return record.index >= record.practiceTotal
          ? ["ready_for_check", "Practice is done. Show what you can do on your own.", "Go to check"]
          : ["resume", queued ?? `Pick up your practice on ${name}.`, "Continue practice"];
      default:
        return ["resume", queued ?? record.routeReason ?? `Today's lesson is ${name}.`, "Start lesson"];
    }
  })();
  return {
    state, sessionId: record.id, phase: record.phase, skill: maybeSkillRef(record.skillId), goalSkill: maybeSkillRef(goalId),
    reason, actionLabel, queuedPrerequisite: record.queuedPrerequisite, dueDate: assignment?.dueDate ?? null,
  };
}

const HISTORY = ["placement_completed", "probe_completed", "check_submitted", "mastery_validated", "mastery_revalidated", "retention_checked", "lesson_started"];

export async function progressFor(db: Database, studentId: string, timeZone: string): Promise<Progress> {
  const [stateRows, activity, events] = await Promise.all([
    db.skillStates.list({ studentId }), db.activity.list({ studentId }), db.events.list({ studentId }),
  ]);
  const states = new Map(stateRows.map((s) => [s.skillId, s]));
  const monday = weekStart(localDate(new Date(), timeZone));
  return {
    skills: release.skills.map((skill) => {
      const state = states.get(skill.id);
      const waiting = state?.status === "validated";
      return {
        skill: skillRef(skill.id), status: state?.status ?? "not_started", prerequisites: skill.prerequisites,
        validatedAt: state?.validatedAt ?? null, retentionDueAt: waiting ? state.retentionDueAt : null,
        retentionClosesAt: waiting ? state.retentionClosesAt : null, retainedAt: state?.retainedAt ?? null, lastScore: state?.lastScore ?? null,
      };
    }),
    validatedCount: stateRows.filter(isMastered).length,
    activeMinutesThisWeek: activeMinutes(activity.filter((i) => localDate(i.startAt, timeZone) >= monday)),
    history: events
      .filter((e) => HISTORY.includes(e.type))
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, 30)
      .map((e) => ({ id: e.id, at: e.at, label: e.label, detail: e.detail })),
  };
}

export async function progress(db: Database, user: UserRecord): Promise<Progress> {
  const [, home] = await Promise.all([studentClassId(db, user.id), school(db, user.schoolId)]);
  return progressFor(db, user.id, home.timeZone);
}

/* ---------- transitions ---------- */

async function save(db: Database, record: SessionRecord): Promise<SessionRecord> {
  const [saved] = await Promise.all([
    db.sessions.put({ ...record, revision: record.revision + 1, updatedAt: nowIso() }), bumpClass(db, record.classId),
  ]);
  return saved;
}

async function startCheck(db: Database, user: UserRecord, record: SessionRecord): Promise<SessionRecord> {
  const skillId = record.skillId!;
  const form = await availableForm(db, record.studentId, skillId);
  if (!form) {
    await bankExhausted(db, record.studentId, record.classId, record.assignmentId, skillId, "check");
    return save(db, { ...record, phase: "complete", closed: true });
  }
  await addEvent(db, record.studentId, record.classId, "check_started", `Started independent check: ${skillTitle(skillId)}`, `Form ${form.form}, ${form.itemIds.length} questions.`);
  // The conditions of an attempt are fixed when its form is chosen.
  return save(db, {
    ...record, phase: "check", form: form.form, itemIds: form.itemIds, answers: {}, unsure: [], total: form.itemIds.length,
    accommodations: user.accommodations, policyVersion: POLICY.version, releaseId: form.releaseId,
  });
}

/** Closes a result and opens whatever follows it. */
async function followResult(db: Database, user: UserRecord, record: SessionRecord): Promise<SessionRecord | null> {
  const [open, assignment, rooms] = await Promise.all([
    openSessions(db, user.id), record.assignmentId ? db.assignments.get(record.assignmentId) : undefined, activeRooms(db, user.id),
  ]);
  const others = open.filter((s) => s.id !== record.id && s.kind !== "retention");
  const outcome = record.result!.outcome;
  const review = outcome === "review_due";
  // A review is opened even when a lesson is waiting; the lesson resumes after it.
  if (!review && others.length) return others[0];
  if (review || ((outcome === "continue_practice" || outcome === "needs_support") && (!assignment || assignment.status === "open"))) {
    return createSkillSession(db, user, {
      classId: record.classId, assignmentId: record.assignmentId, skillId: record.skillId!, goalSkillId: record.goalSkillId ?? record.skillId!,
      routeReason: review ? `A quick review of ${shortName(record.skillId!)} comes next.` : record.routeReason ?? "", queued: !review && record.queuedPrerequisite, corrective: true,
    });
  }
  return createNext(db, user, rooms);
}

export async function advance(db: Database, user: UserRecord, id: string): Promise<Session> {
  const record = await ownSession(db, user, id);
  if (record.closed) {
    const next = record.nextSessionId ? await db.sessions.get(record.nextSessionId) : undefined;
    return next ? toSession(db, next) : completeView(db, record);
  }
  await touchPresence(db, user.id, record.classId, true);
  switch (record.phase) {
    case "instruction":
    case "corrective": {
      await addEvent(db, user.id, record.classId, "lesson_started", `Started ${record.phase === "corrective" ? "review" : "practice"}: ${skillTitle(record.skillId)}`, `${record.practiceTotal} guided questions.`);
      return toSession(db, await save(db, { ...record, phase: "practice", index: 0, tries: 0, answers: {}, total: record.practiceTotal }));
    }
    case "practice": {
      // A double click on the lesson button lands here before any answer; treat it as already done.
      if (record.index === 0 && record.tries === 0) return toSession(db, record);
      if (record.index < record.practiceTotal) throw new HttpError(409, "Finish the practice questions before the check.");
      return toSession(db, await startCheck(db, user, record));
    }
    case "result": {
      const closed = await save(db, { ...record, closed: true });
      const next = await followResult(db, user, closed);
      if (!next) return completeView(db, closed);
      await db.sessions.put({ ...closed, nextSessionId: next.id });
      return toSession(db, next);
    }
    default:
      throw new HttpError(409, "Submit your answers before moving on.");
  }
}

/* ---------- responses ---------- */

function answerText(item: Item, answer: string, unsure: boolean) {
  if (unsure || answer === "") return "Not sure";
  return item.choices?.find((c) => c.id === answer)?.label ?? answer;
}

function correctText(item: Item) {
  return item.choices?.find((c) => c.id === item.answer)?.label ?? item.answer;
}

async function recordResponse(db: Database, record: SessionRecord, item: Item, answer: string, unsure: boolean, key: string) {
  const correct = !unsure && isCorrect(item, answer);
  await db.responses.put({
    id: key, sessionId: record.id, studentId: record.studentId, classId: record.classId, skillId: item.skillId, itemId: item.id,
    family: item.family, phase: record.phase, answer, correct, unsure, misconception: unsure ? null : misconceptionFor(item, answer), at: nowIso(),
  });
  return correct;
}

async function trackStruggle(db: Database, record: SessionRecord, item: Item, answer: string, unsure: boolean, correct: boolean, requestId: string) {
  const current = (await db.streaks.get(record.studentId)) ?? { id: record.studentId, count: 0, requestIds: [] };
  const next = recordPracticeAnswer(current, requestId, correct);
  await db.streaks.put({ id: record.studentId, count: next.count, requestIds: next.requestIds });
  if (!next.flag) return;
  const code = unsure ? null : misconceptionFor(item, answer);
  const mistake = code ? ` Latest mistake: ${release.misconceptionLabels[code]}.` : "";
  await raiseFlag(db, {
    studentId: record.studentId, classId: record.classId, assignmentId: record.assignmentId, type: "struggle", skillId: record.skillId,
    reason: `${next.count >= STRUGGLE_STREAK ? next.count : STRUGGLE_STREAK} consecutive practice errors on ${skillTitle(record.skillId)}.${mistake}`,
  });
}

export async function respond(db: Database, user: UserRecord, id: string, body: z.infer<typeof respondBody>): Promise<RespondResult> {
  let record = await ownSession(db, user, id);
  const replay = record.requests[body.requestId];
  if (replay) {
    if (replay.itemId !== body.itemId) throw new HttpError(409, "That request id was already used for another question.");
    return { accepted: true, feedback: replay.feedback, session: await toSession(db, record) };
  }
  const { phase } = record;
  if (record.closed || !["placement", "practice", "check", "retention"].includes(phase)) throw new HttpError(409, "This session is not taking answers.");
  if (body.revision !== record.revision) throw new HttpError(409, "This session changed somewhere else. Reload to continue.");
  const current = phase === "placement" ? record.itemIds.at(-1) : phase === "practice" ? record.itemIds[record.index] : undefined;
  const belongs = current ? body.itemId === current : (phase === "check" || phase === "retention") && record.itemIds.includes(body.itemId);
  if (!belongs || (phase === "practice" && record.index >= record.practiceTotal)) throw new HttpError(409, "That question is not the current one. Reload to continue.");

  const item = getItem(body.itemId, record.releaseId)!;
  const unsure = body.unsure === true;
  const answer = unsure ? "" : body.answer.trim();
  if (!unsure && !isWellFormed(item.responseType, answer, item.choices?.map((c) => c.id))) {
    throw new HttpError(400, item.responseType === "multiple_choice" ? "Choose one of the options." : item.responseType === "fraction" ? "Enter a fraction such as 3/4, or a whole number." : "Enter a whole number.");
  }
  const placing = phase === "placement";
  const [snapshot, focus] = await Promise.all([
    placing ? db.placements.get(user.id) : undefined, placing ? placementFocus(db, user.id) : undefined, touchPresence(db, user.id, record.classId, true),
  ]);

  let feedback: RespondResult["feedback"] = null;
  record = { ...record, answers: { ...record.answers, [item.id]: answer }, unsure: unsure ? [...record.unsure.filter((u) => u !== item.id), item.id] : record.unsure.filter((u) => u !== item.id) };

  if (phase === "practice") {
    const attempt = record.tries + 1;
    const correct = await recordResponse(db, record, item, answer, unsure, `${record.id}:${body.requestId}`);
    await trackStruggle(db, record, item, answer, unsure, correct, body.requestId);
    const moveOn = correct || attempt >= MAX_TRIES;
    feedback = {
      correct,
      message: correct
        ? `Correct. ${item.explanation}`
        : moveOn
          ? `The answer is ${correctText(item)}. ${item.explanation}`
          : unsure ? "That is fine. Ask for a hint, then give it a try." : "Not quite. Check your steps and try again, or ask for a hint.",
    };
    record = { ...record, index: moveOn ? record.index + 1 : record.index, tries: moveOn ? 0 : attempt };
  } else if (phase === "placement") {
    const correct = await recordResponse(db, record, item, answer, unsure, `${record.id}:${item.id}`);
    const bank = placementBank(record.releaseId);
    const { strand } = getSkill(item.skillId, record.releaseId)!;
    const observations = [...record.observations, { itemId: item.id, family: item.family, skillId: item.skillId, strand, band: item.band, correct, unsure }];
    const prior = snapshot?.observations ?? [];
    const probe = isProbe(record);
    const step = probe
      ? { total: PROBE_MAX, item: nextProbeItem(openPrerequisites(record.goalSkillId!, release.skills, await validatedSkills(db, user.id)), bank, prior, observations) }
      : nextPlacementStep(bank, observations, user.grade ?? 6, focus);
    record = { ...record, observations, total: step.total, itemIds: step.item ? [...record.itemIds, step.item.id] : record.itemIds };
    if (!step.item) record = probe ? await finalizeProbe(db, user, record, prior) : await finalizePlacement(db, user, record);
  } else {
    await recordResponse(db, record, item, answer, unsure, `${record.id}:${item.id}`);
  }

  record = await save(db, { ...record, requests: { ...record.requests, [body.requestId]: { itemId: item.id, answer, feedback } } });
  return { accepted: true, feedback, session: await toSession(db, record) };
}

/* ---------- finalization ---------- */

const result = (input: Omit<SessionResult, "policyVersion" | "submittedAt">): SessionResult => ({ ...input, policyVersion: POLICY.version, submittedAt: nowIso() });

/** The route sentence shown with a placement or probe result. */
async function nextStepText(db: Database, studentId: string): Promise<string> {
  const goal = (await assignmentsFor(db, studentId)).find((a) => a.status === "open" && a.type === "skill");
  if (!goal) return "Your teacher can see where to start and will set your goal.";
  return explainRoute(goal.skillId!, goal.overrideReason ? directRoute(goal.skillId!) : await routeFor(db, studentId, goal.skillId!), goal.overrideReason);
}

/** Probe answers join the route evidence. The strand estimates from placement stay as they were. */
async function finalizeProbe(db: Database, user: UserRecord, record: SessionRecord, prior: Observation[]): Promise<SessionRecord> {
  const snapshot = await db.placements.get(record.studentId);
  await db.placements.put({
    ...(snapshot ?? { id: record.studentId, studentId: record.studentId, at: nowIso(), estimates: [] }), observations: [...prior, ...record.observations],
  });
  const skills = [...new Set(record.observations.map((o) => o.skillId))];
  const summary = skills.map((id) => {
    const mine = record.observations.filter((o) => o.skillId === id);
    return `${skillTitle(id)}: ${mine.filter((o) => o.correct).length} of ${mine.length} correct`;
  }).join("; ");
  await addEvent(db, record.studentId, record.classId, "probe_completed", "Finished a short prerequisite check", `${summary}. This sets the route only; no skill is validated by it.`);
  await emit(db, { schoolId: user.schoolId, type: "probe_completed", subjectId: record.studentId, sessionId: record.id, payload: { questions: record.observations.length } });
  return {
    ...record, phase: "result",
    result: result({
      score: record.observations.filter((o) => o.correct).length, total: record.observations.length, outcome: "placed", headline: "Your next step is ready",
      detail: await nextStepText(db, record.studentId), review: [],
    }),
  };
}

async function finalizePlacement(db: Database, user: UserRecord, record: SessionRecord): Promise<SessionRecord> {
  const estimates = STRANDS.map((strand) => estimateBand(strand, record.observations.filter((o) => o.strand === strand)));
  const assignment = record.assignmentId ? await db.assignments.get(record.assignmentId) : undefined;
  await Promise.all([
    db.placements.put({ id: record.studentId, studentId: record.studentId, at: nowIso(), observations: record.observations, estimates }),
    assignment && db.assignments.put({ ...assignment, status: "done" }),
  ]);
  const detail = await nextStepText(db, record.studentId);
  const score = record.observations.filter((o) => o.correct).length;
  const summary = estimates.map((e) => `${e.strand}: ${e.band ? `band ${e.band}` : "uncertain"} (${e.confidence} confidence, ${e.observations} questions)`).join("; ");
  await addEvent(db, record.studentId, record.classId, "placement_completed", "Finished placement", summary);
  await emit(db, { schoolId: user.schoolId, type: "placement_completed", subjectId: record.studentId, sessionId: record.id, payload: { questions: record.observations.length, policyVersion: POLICY.version } });
  // Only inconsistent evidence needs a review; a strand with no correct answers is simply reported as uncertain.
  if (STRANDS.some((strand) => isAmbiguous(record.observations.filter((o) => o.strand === strand)))) {
    await raiseFlag(db, {
      studentId: record.studentId, classId: record.classId, assignmentId: record.assignmentId, type: "placement_review", skillId: null,
      reason: `Placement evidence is mixed. ${summary}.`,
    });
  }
  return {
    ...record, phase: "result",
    result: result({ score, total: record.observations.length, outcome: "placed", headline: "Your starting point is ready", detail, review: [] }),
  };
}

async function finalizeAssessment(db: Database, user: UserRecord, record: SessionRecord): Promise<SessionRecord> {
  const skillId = record.skillId!;
  const title = skillTitle(skillId)!;
  const review = record.itemIds.map((itemId) => {
    const item = getItem(itemId, record.releaseId)!;
    const answer = record.answers[itemId] ?? "";
    const unsure = record.unsure.includes(itemId);
    return {
      itemId, prompt: item.prompt, yourAnswer: answerText(item, answer, unsure), correct: !unsure && isCorrect(item, answer),
      explanation: item.explanation,
    };
  });
  const score = review.filter((r) => r.correct).length;
  const total = review.length;
  const state = await skillState(db, record.studentId, skillId);
  const tally = `${score} of ${total} correct`;
  const milestone = (type: string, payload: Record<string, string | number | boolean | null> = {}) => emit(db, {
    schoolId: user.schoolId, type, actorId: user.id, subjectId: record.studentId, sessionId: record.id,
    payload: { skillId, score, total, policyVersion: record.policyVersion, releaseId: record.releaseId, ...payload },
  });

  if (record.kind === "retention") {
    const outcome = scoreRetention(score);
    await db.skillStates.put({
      ...state, id: stateId(record.studentId, skillId), status: outcome, lastScore: `${score}/${total}`,
      retainedAt: outcome === "retained" ? nowIso() : state.retainedAt,
    });
    await addEvent(db, record.studentId, record.classId, "retention_checked", `Follow-up on ${title}`, `${tally}. ${outcome === "retained" ? "Retained." : "Review scheduled; the earlier validation stays on record."}`);
    await milestone("retention_checked", { outcome });
    return {
      ...record, phase: "result",
      result: result({
        score, total, outcome, review,
        headline: outcome === "retained" ? "You still have it" : "Time for a quick review",
        detail: outcome === "retained" ? `${tally}. This skill is marked as retained.` : `${tally}. A short review comes next. Your earlier result stays on record.`,
      }),
    };
  }

  const decision = scoreCheck(score, state.failedChecks);
  const passed = decision.outcome === "validated";
  let followUp = false;
  let nextForm = false;
  await addEvent(db, record.studentId, record.classId, "check_submitted", `Submitted check: ${title}`, `Form ${record.form}, ${tally}, policy ${record.policyVersion}.`);
  await milestone("check_submitted", { outcome: decision.outcome, form: record.form });
  if (passed) {
    const at = new Date();
    const window = retentionWindow(at);
    const first = !state.validatedAt;
    followUp = (await followUpItems(db, record.studentId, skillId)) !== null;
    await db.skillStates.put({
      // The date of the first validation is history and is never rewritten.
      ...state, status: "validated", validatedAt: state.validatedAt ?? at.toISOString(), retentionDueAt: followUp ? window.dueAt.toISOString() : null,
      retentionClosesAt: followUp ? window.closesAt.toISOString() : null, retainedAt: null, lastScore: `${score}/${total}`, failedChecks: 0,
    });
    const event = first ? "mastery_validated" : "mastery_revalidated";
    await addEvent(db, record.studentId, record.classId, event, `${first ? "Validated" : "Validated again"}: ${title}`, `${getSkill(skillId)!.standard}, form ${record.form}, ${tally}.`);
    await milestone(event);
    // A review the teacher asked for on this skill ends here.
    const assignment = record.assignmentId ? await db.assignments.get(record.assignmentId) : undefined;
    if (assignment?.status === "open" && assignment.skillId === skillId) await db.assignments.put({ ...assignment, status: "done" });
    await resolveFlags(db, record.studentId, ["struggle", "repeated_check_failure", "bank_exhausted"], `Resolved by later evidence: passed the check with ${tally}.`, skillId);
    await db.streaks.put({ id: record.studentId, count: 0, requestIds: [] });
  } else {
    await db.skillStates.put({
      ...state, status: state.validatedAt ? "review_due" : "in_progress", lastScore: `${score}/${total}`, failedChecks: state.failedChecks + 1,
    });
    if (decision.staffReview) {
      const suggestion = suggestPrerequisite(skillId, release.skills, await validatedSkills(db, record.studentId));
      await raiseFlag(db, {
        studentId: record.studentId, classId: record.classId, assignmentId: record.assignmentId, type: "repeated_check_failure", skillId,
        reason: `${state.failedChecks + 1} independent checks on ${title} were not passed. Latest: ${tally}. ${suggestion ? `Suggested next: go back to "${skillTitle(suggestion)}", or review in a small group.` : "Review this work with the student or in a small group."}`,
      });
    }
    // The current form counts as seen because its responses are stored.
    nextForm = (await availableForm(db, record.studentId, skillId)) !== null;
    if (!nextForm) await bankExhausted(db, record.studentId, record.classId, record.assignmentId, skillId, "check");
  }
  return {
    ...record, phase: "result",
    result: result({
      score, total, outcome: decision.outcome, review,
      headline: passed ? "Validated on your own" : decision.outcome === "continue_practice" ? "Almost there" : "Let's build this up",
      detail: passed
        ? `${tally}. ${title} is validated.${followUp ? ` A short follow-up opens in ${POLICY.retentionMinDays} days.` : ""}`
        : nextForm
          ? `${tally}. A short review comes next, then a new check with different questions.`
          : `${tally}. A short review comes next. You have used every check for this skill, so your teacher will decide what follows.`,
    }),
  };
}

export async function submit(db: Database, user: UserRecord, id: string): Promise<Session> {
  let record = await ownSession(db, user, id);
  if (record.result) return toSession(db, record);
  if (record.closed) throw new HttpError(409, "This session was replaced. Go back to Today.");
  if (record.phase === "placement") throw new HttpError(409, "Answer the remaining placement questions first.");
  if (record.phase !== "check" && record.phase !== "retention") throw new HttpError(409, "There is nothing to submit yet.");
  const missing = record.itemIds.filter((itemId) => record.answers[itemId] === undefined).length;
  if (missing) throw new HttpError(409, `Answer every question before submitting. ${missing} left.`);
  // Everything scoring looks at, asked for together.
  const own = { studentId: record.studentId, skillId: record.skillId! };
  await Promise.all([touchPresence(db, user.id, record.classId, true), db.sessions.list(own), db.responses.list(own), db.flags.list({ studentId: record.studentId })]);
  record = await save(db, await finalizeAssessment(db, user, record));
  return toSession(db, record);
}

/**
 * A heartbeat means the student is doing something on the page. A passive one only says the page is still open,
 * which is what makes a later silence readable as "offline".
 */
export async function heartbeat(db: Database, user: UserRecord, id: string, passive: boolean) {
  const record = await ownSession(db, user, id);
  if (!record.closed) await touchPresence(db, user.id, record.classId, !passive, passive);
  return { ok: true as const };
}
