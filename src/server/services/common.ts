import type { SkillRef, User } from "@/domain/contracts";
import { POLICY, type FlagType } from "@/domain/enums";
import { getSkill, shortSkillName } from "../curriculum/release";
import type { Database } from "../store/repository";
import type { ClassRoom, FlagRecord, School, SkillState, UserRecord } from "../store/types";
import { newId, nowIso } from "../util";
import { HttpError } from "../errors";

export function skillRef(id: string): SkillRef {
  const skill = getSkill(id);
  if (!skill) throw new HttpError(404, "Skill not found.");
  return { id: skill.id, title: skill.title, standard: skill.standard, grade: skill.grade, strand: skill.strand };
}
export const maybeSkillRef = (id: string | null | undefined) => (id ? skillRef(id) : null);
export const skillTitle = (id: string | null | undefined) => (id ? getSkill(id)?.title ?? null : null);

/** Wording for sentences such as "Build equivalent ratios before starting unit rates." */
export const shortName = (id: string) => shortSkillName(id) ?? "this skill";

/** Classes a student belongs to now. Ending the enrollment or archiving the class ends access. */
export async function activeRooms(db: Database, studentId: string): Promise<ClassRoom[]> {
  const enrolled = await db.enrollments.list({ studentId, endedAt: null });
  const rooms = await Promise.all(enrolled.map((e) => db.classes.get(e.classId)));
  return rooms.filter((room): room is ClassRoom => Boolean(room && !room.archivedAt));
}

export async function classIdsFor(db: Database, user: UserRecord): Promise<string[]> {
  if (user.role === "student") return (await activeRooms(db, user.id)).map((room) => room.id);
  if (user.role !== "teacher" && user.role !== "school_admin") return [];
  const classes = (await db.classes.list({ schoolId: user.schoolId })).filter((c) => !c.archivedAt);
  if (user.role === "teacher") return classes.filter((c) => c.teacherIds.includes(user.id)).map((c) => c.id);
  return user.role === "school_admin" ? classes.map((c) => c.id) : [];
}

export async function userDto(db: Database, user: UserRecord): Promise<User> {
  return {
    id: user.id, name: user.name, role: user.role, schoolId: user.schoolId, active: user.active,
    classIds: await classIdsFor(db, user),
    ...(user.email ? { email: user.email } : {}), ...(user.grade ? { grade: user.grade } : {}),
  };
}

export async function school(db: Database, id: string): Promise<School> {
  return (await db.schools.get(id)) ?? { id, name: "School", timeZone: "America/Chicago" };
}

/** Signals to live class views that something changed. */
export async function bumpClass(db: Database, classId: string) {
  const room = await db.classes.get(classId);
  if (room) await db.classes.put({ ...room, version: room.version + 1 });
}

export async function audit(db: Database, actor: UserRecord | null, schoolId: string, action: string, target: string, targetUserId: string | null = null) {
  await db.audit.put({ id: newId("aud"), schoolId, at: nowIso(), actorId: actor?.id ?? null, action, target, targetUserId });
}

export async function addEvent(db: Database, studentId: string, classId: string, type: string, label: string, detail: string, at = nowIso()) {
  await db.events.put({ id: newId("evt"), studentId, classId, at, type, label, detail });
}

export const stateId = (studentId: string, skillId: string) => `${studentId}:${skillId}`;

export async function skillState(db: Database, studentId: string, skillId: string): Promise<SkillState> {
  return (
    (await db.skillStates.get(stateId(studentId, skillId))) ?? {
      id: stateId(studentId, skillId), studentId, skillId, status: "not_started", validatedAt: null, retentionDueAt: null,
      retentionClosesAt: null, retainedAt: null, lastScore: null, failedChecks: 0,
    }
  );
}

export const isMastered = (state: SkillState) => state.status === "validated" || state.status === "retained" || state.status === "review_due";

export const FLAG_TITLES: Record<FlagType, string> = {
  struggle: "Needs help", idle: "Idle", offline: "Offline", repeated_check_failure: "Independent check not passed twice",
  placement_review: "Review placement", bank_exhausted: "No unused check form left",
};
export const STRUGGLE_STREAK = POLICY.struggleStreak;

/** At most one unresolved flag of each type per learner and assignment. */
export async function raiseFlag(
  db: Database,
  input: { studentId: string; classId: string; assignmentId: string | null; type: FlagType; reason: string; skillId: string | null },
): Promise<FlagRecord> {
  const at = nowIso();
  const existing = (await db.flags.list({ studentId: input.studentId, type: input.type, assignmentId: input.assignmentId })).find((f) => f.status !== "resolved");
  if (existing) return db.flags.put({ ...existing, reason: input.reason, skillId: input.skillId, lastSignalAt: at });
  await addEvent(db, input.studentId, input.classId, "flag_opened", FLAG_TITLES[input.type], input.reason);
  return db.flags.put({ ...input, id: newId("flg"), status: "open", title: FLAG_TITLES[input.type], openedAt: at, lastSignalAt: at, note: null, resolvedAt: null });
}

export async function resolveFlags(db: Database, studentId: string, types: FlagType[], note: string, skillId?: string) {
  const open = (await db.flags.list({ studentId })).filter((f) => f.status !== "resolved" && types.includes(f.type) && (!skillId || f.skillId === skillId));
  await Promise.all(open.map((flag) => db.flags.put({ ...flag, status: "resolved", note, resolvedAt: nowIso() })));
}
