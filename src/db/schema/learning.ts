/**
 * Learner data. Every table carries school_id and student_id so tenant scoping, row level security and
 * verified deletion never need a join. Composite foreign keys keep those copies consistent.
 */
import { sql } from "drizzle-orm";
import { boolean, check, date, foreignKey, index, integer, jsonb, pgTable, primaryKey, text, unique, uniqueIndex } from "drizzle-orm/pg-core";
import { ASSIGNMENT_TYPES, CONFIDENCE, SESSION_PHASES, SKILL_STATUSES } from "../../domain/enums";
import type { BandEstimate, Observation } from "../../domain/rules/placement";
import type { SavedRequest, SessionResult } from "../../server/store/types";
import { createdAt, id, oneOf, seq, ts, updatedAt } from "./_shared";
import { curriculumReleases, itemVersions, skills, skillVersions } from "./curriculum";
import { classrooms, memberships, users } from "./identity";

export const ASSIGNMENT_LEARNER_STATUSES = ["assigned", "in_progress", "completed", "withdrawn"] as const;
export const ATTEMPT_KINDS = ["placement", "practice", "check", "retention"] as const;
export const ATTEMPT_STATUSES = ["in_progress", "submitted", "abandoned"] as const;
export const ATTEMPT_OUTCOMES = ["validated", "continue_practice", "needs_support", "retained", "review_due", "placed"] as const;
export const SESSION_KINDS = ["placement", "skill", "retention"] as const;
export const SIMULATED_PRESENCE = ["working", "idle", "offline"] as const;
export const EVIDENCE_KINDS = ["check_passed", "check_failed", "retention_passed", "retention_failed", "practice", "placement_probe", "override"] as const;

export const assignments = pgTable("assignment", {
  id: id(),
  schoolId: text("school_id").notNull(),
  classroomId: text("classroom_id").notNull(),
  type: text("type", { enum: ASSIGNMENT_TYPES }).notNull(),
  releaseId: text("release_id").notNull().references(() => curriculumReleases.id),
  skillKey: text("skill_key").references(() => skills.key),
  dueDate: date("due_date"),
  overrideReason: text("override_reason"),
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  idempotencyKey: text("idempotency_key").notNull(),
  /** Hash of the request body: same key with a different payload is a conflict, not a replay. */
  payloadHash: text("payload_hash").notNull(),
  createdAt: createdAt(),
  seq: seq(),
}, (t) => [
  foreignKey({ name: "assignment_classroom_fk", columns: [t.schoolId, t.classroomId], foreignColumns: [classrooms.schoolId, classrooms.id] }),
  unique("assignment_school_id_uq").on(t.schoolId, t.id),
  unique("assignment_idempotency_uq").on(t.createdBy, t.idempotencyKey),
  index("assignment_classroom_idx").on(t.classroomId, t.createdAt),
  oneOf("assignment_type_valid", t.type, ASSIGNMENT_TYPES),
  check("assignment_skill_required", sql`${t.type} <> 'skill' or ${t.skillKey} is not null`),
]);

export const assignmentLearners = pgTable("assignment_learner", {
  schoolId: text("school_id").notNull(),
  assignmentId: text("assignment_id").notNull(),
  studentId: text("student_id").notNull(),
  status: text("status", { enum: ASSIGNMENT_LEARNER_STATUSES }).notNull().default("assigned"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  primaryKey({ columns: [t.assignmentId, t.studentId] }),
  unique("assignment_learner_scope_uq").on(t.schoolId, t.assignmentId, t.studentId),
  foreignKey({ name: "assignment_learner_assignment_fk", columns: [t.schoolId, t.assignmentId], foreignColumns: [assignments.schoolId, assignments.id] }).onDelete("cascade"),
  foreignKey({ name: "assignment_learner_member_fk", columns: [t.schoolId, t.studentId], foreignColumns: [memberships.schoolId, memberships.userId] }).onDelete("cascade"),
  index("assignment_learner_student_idx").on(t.schoolId, t.studentId, t.status),
  oneOf("assignment_learner_status_valid", t.status, ASSIGNMENT_LEARNER_STATUSES),
]);

export const learningSessions = pgTable("learning_session", {
  id: id(),
  schoolId: text("school_id").notNull(),
  studentId: text("student_id").notNull(),
  /** Null for retention sessions, which the schedule queues, and for the review that can follow one. */
  assignmentId: text("assignment_id"),
  classroomId: text("classroom_id").notNull(),
  kind: text("kind", { enum: SESSION_KINDS }).notNull(),
  /** Pinned so in-flight sessions survive later releases. */
  releaseId: text("release_id").notNull().references(() => curriculumReleases.id),
  /** Working skill. Null during placement. */
  skillVersionId: text("skill_version_id"),
  skillKey: text("skill_key").references(() => skills.key),
  goalSkillKey: text("goal_skill_key").references(() => skills.key),
  phase: text("phase", { enum: SESSION_PHASES }).notNull(),
  /** Optimistic concurrency: UPDATE ... WHERE id = ? AND revision = ?. */
  revision: integer("revision").notNull().default(0),
  position: integer("position").notNull().default(0),
  queuedPrerequisite: boolean("queued_prerequisite").notNull().default(false),
  /** Tries on the current guided item, hints served per item, and in-progress placement evidence. */
  itemTries: integer("item_tries").notNull().default(0),
  hintsServed: jsonb("hints_served").$type<Record<string, number>>().notNull().default({}),
  observations: jsonb("observations").$type<Observation[]>().notNull().default([]),
  /** The session that follows a result, so replayed "advance" calls return the same one. */
  nextSessionId: text("next_session_id"),
  pathReason: text("path_reason"),
  lastActivityAt: ts("last_activity_at"),
  lastHeartbeatAt: ts("last_heartbeat_at"),
  completedAt: ts("completed_at"),
  /** Item keys served, in order: the guided sequence during practice, the chosen form during a check. */
  itemKeys: jsonb("item_keys").$type<string[]>().notNull().default([]),
  form: text("form"),
  practiceTotal: integer("practice_total").notNull().default(0),
  total: integer("total").notNull().default(0),
  /** Latest answer per item, and request ids already applied with what was replied. */
  answers: jsonb("answers").$type<Record<string, string>>().notNull().default({}),
  unsure: jsonb("unsure").$type<string[]>().notNull().default([]),
  requests: jsonb("requests").$type<Record<string, SavedRequest>>().notNull().default({}),
  /** Frozen by a trigger once set, together with the answers it scores. */
  result: jsonb("result").$type<SessionResult>(),
  policyVersion: text("policy_version").notNull().default(""),
  accommodations: jsonb("accommodations").$type<string[]>().notNull().default([]),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  seq: seq(),
}, (t) => [
  foreignKey({ name: "learning_session_learner_fk", columns: [t.schoolId, t.assignmentId, t.studentId], foreignColumns: [assignmentLearners.schoolId, assignmentLearners.assignmentId, assignmentLearners.studentId] }).onDelete("cascade"),
  foreignKey({ name: "learning_session_member_fk", columns: [t.schoolId, t.studentId], foreignColumns: [memberships.schoolId, memberships.userId] }).onDelete("cascade"),
  foreignKey({ name: "learning_session_classroom_fk", columns: [t.schoolId, t.classroomId], foreignColumns: [classrooms.schoolId, classrooms.id] }),
  foreignKey({ name: "learning_session_skill_fk", columns: [t.releaseId, t.skillVersionId], foreignColumns: [skillVersions.releaseId, skillVersions.id] }),
  unique("learning_session_scope_uq").on(t.id, t.schoolId, t.studentId),
  unique("learning_session_release_uq").on(t.id, t.releaseId),
  uniqueIndex("learning_session_open_uq").on(t.assignmentId, t.studentId).where(sql`${t.completedAt} is null and ${t.assignmentId} is not null`),
  uniqueIndex("learning_session_open_retention_uq").on(t.studentId, t.skillVersionId).where(sql`${t.completedAt} is null and ${t.kind} = 'retention'`),
  /** `<release id>:<skill key>`, so the two columns cannot disagree. */
  check("learning_session_skill_matches", sql`${t.skillVersionId} is null or ${t.skillKey} is null or ${t.skillVersionId} = ${t.releaseId} || ':' || ${t.skillKey}`),
  oneOf("learning_session_kind_valid", t.kind, SESSION_KINDS),
  index("learning_session_student_idx").on(t.schoolId, t.studentId, t.updatedAt),
  oneOf("learning_session_phase_valid", t.phase, SESSION_PHASES),
  check("learning_session_counters", sql`${t.revision} >= 0 and ${t.position} >= 0`),
]);

/** Visible-and-engaged windows; active minutes are the union of these, never heartbeat counts. */
export const activityIntervals = pgTable("activity_interval", {
  id: id(),
  schoolId: text("school_id").notNull(),
  studentId: text("student_id").notNull(),
  classroomId: text("classroom_id"),
  sessionId: text("session_id"),
  startedAt: ts("started_at").notNull(),
  endedAt: ts("ended_at").notNull(),
  seq: seq(),
}, (t) => [
  foreignKey({ name: "activity_interval_member_fk", columns: [t.schoolId, t.studentId], foreignColumns: [memberships.schoolId, memberships.userId] }).onDelete("cascade"),
  foreignKey({ name: "activity_interval_classroom_fk", columns: [t.schoolId, t.classroomId], foreignColumns: [classrooms.schoolId, classrooms.id] }),
  foreignKey({ name: "activity_interval_session_fk", columns: [t.sessionId, t.schoolId, t.studentId], foreignColumns: [learningSessions.id, learningSessions.schoolId, learningSessions.studentId] }).onDelete("cascade"),
  index("activity_interval_student_idx").on(t.schoolId, t.studentId, t.startedAt),
  index("activity_interval_session_idx").on(t.sessionId),
  check("activity_interval_ordered", sql`${t.endedAt} >= ${t.startedAt}`),
]);

/** One pinned form: release, policy and accommodations are frozen at start. */
export const attempts = pgTable("attempt", {
  id: id(),
  schoolId: text("school_id").notNull(),
  studentId: text("student_id").notNull(),
  sessionId: text("session_id").notNull(),
  releaseId: text("release_id").notNull(),
  skillVersionId: text("skill_version_id"),
  kind: text("kind", { enum: ATTEMPT_KINDS }).notNull(),
  form: text("form"),
  policyVersion: text("policy_version").notNull(),
  policy: jsonb("policy").$type<Record<string, string | number>>().notNull(),
  accommodations: jsonb("accommodations").$type<string[]>().notNull().default([]),
  status: text("status", { enum: ATTEMPT_STATUSES }).notNull().default("in_progress"),
  score: integer("score"),
  total: integer("total"),
  outcome: text("outcome", { enum: ATTEMPT_OUTCOMES }),
  startedAt: ts("started_at").notNull().defaultNow(),
  submittedAt: ts("submitted_at"),
}, (t) => [
  foreignKey({ name: "attempt_session_fk", columns: [t.sessionId, t.schoolId, t.studentId], foreignColumns: [learningSessions.id, learningSessions.schoolId, learningSessions.studentId] }).onDelete("cascade"),
  foreignKey({ name: "attempt_session_release_fk", columns: [t.sessionId, t.releaseId], foreignColumns: [learningSessions.id, learningSessions.releaseId] }).onDelete("cascade"),
  foreignKey({ name: "attempt_skill_fk", columns: [t.releaseId, t.skillVersionId], foreignColumns: [skillVersions.releaseId, skillVersions.id] }),
  unique("attempt_scope_uq").on(t.id, t.schoolId, t.studentId, t.releaseId),
  unique("attempt_owner_uq").on(t.id, t.schoolId, t.studentId),
  uniqueIndex("attempt_in_progress_uq").on(t.sessionId).where(sql`${t.status} = 'in_progress'`),
  index("attempt_student_idx").on(t.schoolId, t.studentId, t.startedAt),
  index("attempt_session_idx").on(t.sessionId),
  oneOf("attempt_kind_valid", t.kind, ATTEMPT_KINDS),
  oneOf("attempt_status_valid", t.status, ATTEMPT_STATUSES),
  oneOf("attempt_outcome_valid", t.outcome, ATTEMPT_OUTCOMES),
  check("attempt_submitted_at", sql`(${t.status} = 'submitted') = (${t.submittedAt} is not null)`),
  check("attempt_score_range", sql`${t.score} between 0 and ${t.total}`),
]);

export const attemptItems = pgTable("attempt_item", {
  schoolId: text("school_id").notNull(),
  studentId: text("student_id").notNull(),
  attemptId: text("attempt_id").notNull(),
  releaseId: text("release_id").notNull(),
  itemVersionId: text("item_version_id").notNull(),
  sequence: integer("sequence").notNull(),
}, (t) => [
  primaryKey({ columns: [t.attemptId, t.itemVersionId] }),
  unique("attempt_item_sequence_uq").on(t.attemptId, t.sequence),
  foreignKey({ name: "attempt_item_attempt_fk", columns: [t.attemptId, t.schoolId, t.studentId, t.releaseId], foreignColumns: [attempts.id, attempts.schoolId, attempts.studentId, attempts.releaseId] }).onDelete("cascade"),
  foreignKey({ name: "attempt_item_item_fk", columns: [t.releaseId, t.itemVersionId], foreignColumns: [itemVersions.releaseId, itemVersions.id] }),
  index("attempt_item_student_idx").on(t.schoolId, t.studentId),
  index("attempt_item_item_idx").on(t.itemVersionId),
]);

/**
 * One scored answer. The app writes these against the session (session_id, item_key, phase); session_id has no foreign
 * key because history imported from before a session was kept is allowed. The attempt columns are for pinned attempts,
 * where rows are append-only and frozen once the attempt is submitted.
 */
export const itemResponses = pgTable("item_response", {
  id: id(),
  schoolId: text("school_id").notNull(),
  studentId: text("student_id").notNull(),
  classroomId: text("classroom_id"),
  sessionId: text("session_id"),
  skillKey: text("skill_key").references(() => skills.key),
  itemKey: text("item_key"),
  familyKey: text("family_key"),
  phase: text("phase", { enum: SESSION_PHASES }),
  attemptId: text("attempt_id"),
  itemVersionId: text("item_version_id"),
  requestId: text("request_id"),
  sequence: integer("sequence"),
  answer: text("answer").notNull(),
  unsure: boolean("unsure").notNull().default(false),
  /** Set immediately in practice, at finalization otherwise. Never sent to students before then. */
  correct: boolean("correct"),
  misconceptionCode: text("misconception_code"),
  /** Guided practice only: what was returned, so a replayed request gets the same reply. */
  feedback: jsonb("feedback").$type<{ correct: boolean; message: string }>(),
  createdAt: createdAt(),
  seq: seq(),
}, (t) => [
  foreignKey({ name: "item_response_member_fk", columns: [t.schoolId, t.studentId], foreignColumns: [memberships.schoolId, memberships.userId] }).onDelete("cascade"),
  foreignKey({ name: "item_response_classroom_fk", columns: [t.schoolId, t.classroomId], foreignColumns: [classrooms.schoolId, classrooms.id] }),
  index("item_response_session_idx").on(t.sessionId),
  oneOf("item_response_phase_valid", t.phase, SESSION_PHASES),
  check("item_response_source", sql`num_nonnulls(${t.sessionId}, ${t.attemptId}) >= 1`),
  foreignKey({ name: "item_response_attempt_item_fk", columns: [t.attemptId, t.itemVersionId], foreignColumns: [attemptItems.attemptId, attemptItems.itemVersionId] }).onDelete("cascade"),
  foreignKey({ name: "item_response_scope_fk", columns: [t.attemptId, t.schoolId, t.studentId], foreignColumns: [attempts.id, attempts.schoolId, attempts.studentId] }).onDelete("cascade"),
  unique("item_response_request_uq").on(t.attemptId, t.requestId),
  unique("item_response_sequence_uq").on(t.attemptId, t.sequence),
  index("item_response_student_idx").on(t.schoolId, t.studentId, t.createdAt),
  check("item_response_sequence_positive", sql`${t.sequence} >= 1`),
  check("item_response_answer_length", sql`char_length(${t.answer}) <= 40`),
]);

export const placementSnapshots = pgTable("placement_snapshot", {
  id: id(),
  schoolId: text("school_id").notNull(),
  studentId: text("student_id").notNull(),
  attemptId: text("attempt_id").notNull(),
  releaseId: text("release_id").notNull(),
  strand: text("strand").notNull(),
  band: integer("band"),
  confidence: text("confidence", { enum: CONFIDENCE }).notNull(),
  observations: integer("observations").notNull(),
  policyVersion: text("policy_version").notNull(),
  /** Staff override of the starting point, recorded apart from the measured band. */
  overrideBand: integer("override_band"),
  overrideReason: text("override_reason"),
  overrideBy: text("override_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
}, (t) => [
  foreignKey({ name: "placement_snapshot_attempt_fk", columns: [t.attemptId, t.schoolId, t.studentId, t.releaseId], foreignColumns: [attempts.id, attempts.schoolId, attempts.studentId, attempts.releaseId] }).onDelete("cascade"),
  unique("placement_snapshot_strand_uq").on(t.attemptId, t.strand),
  index("placement_snapshot_student_idx").on(t.schoolId, t.studentId, t.createdAt),
  oneOf("placement_snapshot_confidence_valid", t.confidence, CONFIDENCE),
  check("placement_snapshot_band_range", sql`${t.band} between 1 and 4 and ${t.overrideBand} between 1 and 4`),
  check("placement_snapshot_override_reason", sql`${t.overrideBand} is null or ${t.overrideReason} is not null`),
]);

/** The learner's current placement: the evidence and the estimate per strand. One per learner; a new placement replaces it. */
export const learnerPlacements = pgTable("learner_placement", {
  schoolId: text("school_id").notNull(),
  studentId: text("student_id").notNull(),
  at: ts("at").notNull(),
  observations: jsonb("observations").$type<Observation[]>().notNull(),
  estimates: jsonb("estimates").$type<BandEstimate[]>().notNull(),
  seq: seq(),
}, (t) => [
  primaryKey({ columns: [t.schoolId, t.studentId] }),
  foreignKey({ name: "learner_placement_member_fk", columns: [t.schoolId, t.studentId], foreignColumns: [memberships.schoolId, memberships.userId] }).onDelete("cascade"),
]);

/**
 * Bumped once by every transaction that writes a learner's records. Two transactions that touch the same learner at the
 * same time therefore always clash on this row, and the later one runs again with fresh data.
 */
export const learnerRevisions = pgTable("learner_revision", {
  schoolId: text("school_id").notNull(),
  studentId: text("student_id").notNull(),
  revision: integer("revision").notNull().default(1),
}, (t) => [
  primaryKey({ columns: [t.schoolId, t.studentId] }),
  foreignKey({ name: "learner_revision_member_fk", columns: [t.schoolId, t.studentId], foreignColumns: [memberships.schoolId, memberships.userId] }).onDelete("cascade"),
]);

/** Append-only history behind mastery. Updates are rejected; rows leave only through verified deletion. */
export const progressEvidence = pgTable("progress_evidence", {
  id: id(),
  schoolId: text("school_id").notNull(),
  studentId: text("student_id").notNull(),
  skillKey: text("skill_key").notNull().references(() => skills.key),
  releaseId: text("release_id").notNull().references(() => curriculumReleases.id),
  attemptId: text("attempt_id"),
  kind: text("kind", { enum: EVIDENCE_KINDS }).notNull(),
  score: integer("score"),
  total: integer("total"),
  policyVersion: text("policy_version").notNull(),
  detail: text("detail"),
  occurredAt: ts("occurred_at").notNull().defaultNow(),
}, (t) => [
  foreignKey({ name: "progress_evidence_member_fk", columns: [t.schoolId, t.studentId], foreignColumns: [memberships.schoolId, memberships.userId] }).onDelete("cascade"),
  foreignKey({ name: "progress_evidence_attempt_fk", columns: [t.attemptId, t.schoolId, t.studentId, t.releaseId], foreignColumns: [attempts.id, attempts.schoolId, attempts.studentId, attempts.releaseId] }).onDelete("cascade"),
  /** A finalized attempt yields one progression event per skill, however often submit is replayed. */
  uniqueIndex("progress_evidence_attempt_uq").on(t.attemptId, t.skillKey).where(sql`${t.attemptId} is not null`),
  index("progress_evidence_student_idx").on(t.schoolId, t.studentId, t.occurredAt),
  index("progress_evidence_school_time_idx").on(t.schoolId, t.occurredAt, t.kind),
  oneOf("progress_evidence_kind_valid", t.kind, EVIDENCE_KINDS),
  check("progress_evidence_score_range", sql`${t.score} between 0 and ${t.total}`),
]);

/** Current status per learner and skill, updated in the same transaction as the evidence. */
export const masteryProjections = pgTable("mastery_projection", {
  schoolId: text("school_id").notNull(),
  studentId: text("student_id").notNull(),
  skillKey: text("skill_key").notNull().references(() => skills.key),
  status: text("status", { enum: SKILL_STATUSES }).notNull().default("not_started"),
  validatedAt: ts("validated_at"),
  retentionDueAt: ts("retention_due_at"),
  retentionClosesAt: ts("retention_closes_at"),
  retainedAt: ts("retained_at"),
  lastScore: integer("last_score"),
  lastTotal: integer("last_total"),
  failedCheckCount: integer("failed_check_count").notNull().default(0),
  lastEvidenceId: text("last_evidence_id").references(() => progressEvidence.id, { onDelete: "set null" }),
  updatedAt: updatedAt(),
  seq: seq(),
}, (t) => [
  primaryKey({ columns: [t.schoolId, t.studentId, t.skillKey] }),
  foreignKey({ name: "mastery_projection_member_fk", columns: [t.schoolId, t.studentId], foreignColumns: [memberships.schoolId, memberships.userId] }).onDelete("cascade"),
  index("mastery_projection_skill_idx").on(t.schoolId, t.skillKey, t.status),
  index("mastery_projection_retention_idx").on(t.retentionDueAt).where(sql`${t.status} = 'validated'`),
  oneOf("mastery_projection_status_valid", t.status, SKILL_STATUSES),
  check("mastery_projection_validated_at", sql`${t.status} not in ('validated', 'retained', 'review_due') or ${t.validatedAt} is not null`),
]);

/** Consecutive eligible practice errors. Request ids already counted are kept so retries are ignored. */
export const practiceStreaks = pgTable("practice_streak", {
  schoolId: text("school_id").notNull(),
  studentId: text("student_id").notNull(),
  count: integer("count").notNull().default(0),
  requestIds: jsonb("request_ids").$type<string[]>().notNull().default([]),
  updatedAt: updatedAt(),
  seq: seq(),
}, (t) => [
  primaryKey({ columns: [t.schoolId, t.studentId] }),
  foreignKey({ name: "practice_streak_member_fk", columns: [t.schoolId, t.studentId], foreignColumns: [memberships.schoolId, memberships.userId] }).onDelete("cascade"),
  check("practice_streak_count", sql`${t.count} >= 0`),
]);

/** Heartbeat state behind working / idle / offline. */
export const learnerPresence = pgTable("learner_presence", {
  schoolId: text("school_id").notNull(),
  studentId: text("student_id").notNull(),
  lastSeenAt: ts("last_seen_at").notNull(),
  lastActivityAt: ts("last_activity_at").notNull(),
  /** The browser sends passive pings, so silence means a lost connection. */
  pings: boolean("pings").notNull().default(false),
  /** Demo students keep this state until they really use the app. */
  simulated: text("simulated", { enum: SIMULATED_PRESENCE }),
  seq: seq(),
}, (t) => [
  primaryKey({ columns: [t.schoolId, t.studentId] }),
  oneOf("learner_presence_simulated_valid", t.simulated, SIMULATED_PRESENCE),
  foreignKey({ name: "learner_presence_member_fk", columns: [t.schoolId, t.studentId], foreignColumns: [memberships.schoolId, memberships.userId] }).onDelete("cascade"),
]);

/** The learner timeline shown to the student and teacher. */
export const learningEvents = pgTable("learning_event", {
  id: id(),
  schoolId: text("school_id").notNull(),
  studentId: text("student_id").notNull(),
  classroomId: text("classroom_id").notNull(),
  type: text("type").notNull(),
  label: text("label").notNull(),
  detail: text("detail").notNull(),
  at: ts("at").notNull().defaultNow(),
  seq: seq(),
}, (t) => [
  foreignKey({ name: "learning_event_member_fk", columns: [t.schoolId, t.studentId], foreignColumns: [memberships.schoolId, memberships.userId] }).onDelete("cascade"),
  foreignKey({ name: "learning_event_classroom_fk", columns: [t.schoolId, t.classroomId], foreignColumns: [classrooms.schoolId, classrooms.id] }),
  index("learning_event_student_idx").on(t.schoolId, t.studentId, t.at),
]);
