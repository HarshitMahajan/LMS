/** Tutor, attention, safety, delivery, audit, events, exports, data rights and roster imports. */
import { sql } from "drizzle-orm";
import { boolean, check, foreignKey, index, integer, jsonb, pgTable, primaryKey, text, unique, uniqueIndex } from "drizzle-orm/pg-core";
import { DATA_REQUEST_STATUSES, DATA_REQUEST_TYPES, FLAG_STATUSES, FLAG_TYPES, ROLES, SAFETY_CATEGORIES } from "../../domain/enums";
import type { RosterPreview } from "../../domain/contracts";
import { createdAt, id, oneOf, seq, ts, updatedAt } from "./_shared";
import { itemVersions, skills } from "./curriculum";
import { classrooms, memberships, schools, users } from "./identity";
import { assignmentLearners, learningSessions } from "./learning";

export const TUTOR_ROLES = ["student", "tutor"] as const;
export const TUTOR_SOURCES = ["authored", "model", "safety"] as const;
export const NOTIFICATION_STATUSES = ["queued", "sent", "delivered", "failed", "abandoned"] as const;
export const NOTIFICATION_CHANNELS = ["email", "sms", "in_app"] as const;
export const EXPORT_KINDS = ["class_report_csv", "learner_summary", "data_access_package"] as const;
export const EXPORT_STATUSES = ["queued", "running", "complete", "failed", "revoked", "expired"] as const;
export const ROSTER_IMPORT_STATUSES = ["previewed", "committed", "failed", "expired"] as const;
export const ROSTER_ROW_ACTIONS = ["create", "update", "unchanged", "deactivate", "error"] as const;

export const tutorSessions = pgTable("tutor_session", {
  id: id(),
  schoolId: text("school_id").notNull(),
  studentId: text("student_id").notNull(),
  sessionId: text("session_id").notNull(),
  createdAt: createdAt(),
}, (t) => [
  foreignKey({ name: "tutor_session_session_fk", columns: [t.sessionId, t.schoolId, t.studentId], foreignColumns: [learningSessions.id, learningSessions.schoolId, learningSessions.studentId] }).onDelete("cascade"),
  unique("tutor_session_session_uq").on(t.sessionId),
  unique("tutor_session_scope_uq").on(t.id, t.schoolId, t.studentId),
  index("tutor_session_student_idx").on(t.schoolId, t.studentId),
]);

export const tutorMessages = pgTable("tutor_message", {
  id: id(),
  schoolId: text("school_id").notNull(),
  studentId: text("student_id").notNull(),
  /** Checked at commit (deferred), so a learner's sessions and messages can be removed in either order. */
  sessionId: text("session_id").references(() => learningSessions.id),
  itemKey: text("item_key"),
  tutorSessionId: text("tutor_session_id"),
  requestId: text("request_id"),
  role: text("role", { enum: TUTOR_ROLES }).notNull(),
  source: text("source", { enum: TUTOR_SOURCES }),
  text: text("text").notNull(),
  itemVersionId: text("item_version_id").references(() => itemVersions.id),
  hintStep: integer("hint_step"),
  /** Safety-related: visible to the learner and safety staff only, never in teacher transcripts. */
  restricted: boolean("restricted").notNull().default(false),
  /** Moderation and provider metadata only; no prompts or identifiers. */
  meta: jsonb("meta").$type<Record<string, string | number | boolean>>().notNull().default({}),
  createdAt: createdAt(),
  seq: seq(),
}, (t) => [
  foreignKey({ name: "tutor_message_member_fk", columns: [t.schoolId, t.studentId], foreignColumns: [memberships.schoolId, memberships.userId] }).onDelete("cascade"),
  unique("tutor_message_replay_uq").on(t.sessionId, t.requestId, t.role),
  check("tutor_message_owner", sql`num_nonnulls(${t.sessionId}, ${t.tutorSessionId}) >= 1`),
  foreignKey({ name: "tutor_message_session_fk", columns: [t.tutorSessionId, t.schoolId, t.studentId], foreignColumns: [tutorSessions.id, tutorSessions.schoolId, tutorSessions.studentId] }).onDelete("cascade"),
  unique("tutor_message_request_uq").on(t.tutorSessionId, t.requestId, t.role),
  index("tutor_message_session_idx").on(t.tutorSessionId, t.createdAt),
  index("tutor_message_student_idx").on(t.schoolId, t.studentId),
  oneOf("tutor_message_role_valid", t.role, TUTOR_ROLES),
  oneOf("tutor_message_source_valid", t.source, TUTOR_SOURCES),
  check("tutor_message_length", sql`char_length(${t.text}) <= 2000`),
]);

export const attentionFlags = pgTable("attention_flag", {
  id: id(),
  schoolId: text("school_id").notNull(),
  classroomId: text("classroom_id").notNull(),
  studentId: text("student_id").notNull(),
  /** Null for flags raised outside an assignment, such as during a retention sample. */
  assignmentId: text("assignment_id"),
  type: text("type", { enum: FLAG_TYPES }).notNull(),
  status: text("status", { enum: FLAG_STATUSES }).notNull().default("open"),
  skillKey: text("skill_key").references(() => skills.key),
  title: text("title").notNull(),
  reason: text("reason").notNull(),
  note: text("note"),
  /** Ids and counts that support the flag. */
  evidence: jsonb("evidence").$type<Record<string, unknown>>().notNull().default({}),
  openedAt: ts("opened_at").notNull().defaultNow(),
  lastSignalAt: ts("last_signal_at").notNull().defaultNow(),
  acknowledgedAt: ts("acknowledged_at"),
  acknowledgedBy: text("acknowledged_by").references(() => users.id, { onDelete: "set null" }),
  resolvedAt: ts("resolved_at"),
  resolvedBy: text("resolved_by").references(() => users.id, { onDelete: "set null" }),
  resolutionReason: text("resolution_reason"),
  seq: seq(),
}, (t) => [
  foreignKey({ name: "attention_flag_learner_fk", columns: [t.schoolId, t.assignmentId, t.studentId], foreignColumns: [assignmentLearners.schoolId, assignmentLearners.assignmentId, assignmentLearners.studentId] }).onDelete("cascade"),
  foreignKey({ name: "attention_flag_member_fk", columns: [t.schoolId, t.studentId], foreignColumns: [memberships.schoolId, memberships.userId] }).onDelete("cascade"),
  foreignKey({ name: "attention_flag_classroom_fk", columns: [t.schoolId, t.classroomId], foreignColumns: [classrooms.schoolId, classrooms.id] }),
  /** "Open" means not yet resolved: an acknowledged flag still blocks a duplicate. */
  uniqueIndex("attention_flag_one_open_uq").on(t.studentId, sql`coalesce(${t.assignmentId}, '')`, t.type).where(sql`${t.status} <> 'resolved'`),
  index("attention_flag_class_idx").on(t.classroomId, t.status, t.openedAt),
  index("attention_flag_student_idx").on(t.schoolId, t.studentId),
  oneOf("attention_flag_type_valid", t.type, FLAG_TYPES),
  oneOf("attention_flag_status_valid", t.status, FLAG_STATUSES),
  check("attention_flag_resolved_at", sql`(${t.status} = 'resolved') = (${t.resolvedAt} is not null)`),
]);

export const safetyCases = pgTable("safety_case", {
  id: id(),
  schoolId: text("school_id").notNull(),
  studentId: text("student_id").notNull(),
  tutorMessageId: text("tutor_message_id").references(() => tutorMessages.id, { onDelete: "set null" }),
  category: text("category", { enum: SAFETY_CATEGORIES }).notNull(),
  excerpt: text("excerpt").notNull(),
  classifierVersion: text("classifier_version"),
  openedAt: ts("opened_at").notNull().defaultNow(),
  deliveredAt: ts("delivered_at"),
  acknowledgedAt: ts("acknowledged_at"),
  acknowledgedBy: text("acknowledged_by").references(() => users.id, { onDelete: "set null" }),
  disposition: text("disposition"),
  retentionHoldUntil: ts("retention_hold_until"),
  retentionHoldReason: text("retention_hold_reason"),
  seq: seq(),
}, (t) => [
  /** NO ACTION on purpose: deleting a learner requires an explicit decision about their safety cases. */
  foreignKey({ name: "safety_case_member_fk", columns: [t.schoolId, t.studentId], foreignColumns: [memberships.schoolId, memberships.userId] }),
  index("safety_case_queue_idx").on(t.schoolId, t.acknowledgedAt, t.openedAt),
  index("safety_case_student_idx").on(t.schoolId, t.studentId),
  oneOf("safety_case_category_valid", t.category, SAFETY_CATEGORIES),
  check("safety_case_ack_needs_disposition", sql`(${t.acknowledgedAt} is null) = (${t.disposition} is null)`),
  check("safety_case_hold_needs_reason", sql`${t.retentionHoldUntil} is null or ${t.retentionHoldReason} is not null`),
]);

/** Adults a school approved to receive safety alerts, in the order they are tried. */
export const safetyContacts = pgTable("safety_contact", {
  id: id(),
  schoolId: text("school_id").notNull().references(() => schools.id),
  name: text("name").notNull(),
  email: text("email").notNull(),
  priority: integer("priority").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
  seq: seq(),
}, (t) => [index("safety_contact_school_idx").on(t.schoolId, t.active, t.priority)]);

export const notificationDeliveries = pgTable("notification_delivery", {
  id: id(),
  schoolId: text("school_id").notNull().references(() => schools.id),
  safetyCaseId: text("safety_case_id").references(() => safetyCases.id, { onDelete: "cascade" }),
  contactId: text("contact_id").references(() => safetyContacts.id, { onDelete: "set null" }),
  recipientUserId: text("recipient_user_id").references(() => users.id, { onDelete: "set null" }),
  channel: text("channel", { enum: NOTIFICATION_CHANNELS }).notNull(),
  template: text("template").notNull(),
  status: text("status", { enum: NOTIFICATION_STATUSES }).notNull().default("queued"),
  dedupeKey: text("dedupe_key").notNull(),
  attemptCount: integer("attempt_count").notNull().default(0),
  nextAttemptAt: ts("next_attempt_at"),
  sentAt: ts("sent_at"),
  deliveredAt: ts("delivered_at"),
  acknowledgedAt: ts("acknowledged_at"),
  lastError: text("last_error"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  seq: seq(),
}, (t) => [
  unique("notification_delivery_dedupe_uq").on(t.dedupeKey),
  index("notification_delivery_due_idx").on(t.nextAttemptAt).where(sql`${t.status} in ('queued', 'failed')`),
  index("notification_delivery_case_idx").on(t.safetyCaseId),
  oneOf("notification_delivery_status_valid", t.status, NOTIFICATION_STATUSES),
  oneOf("notification_delivery_channel_valid", t.channel, NOTIFICATION_CHANNELS),
]);

/**
 * Append-only and free of foreign keys so it survives deletion of the people it names (ids only, no names).
 * A trigger rejects UPDATE, and DELETE unless the retention job sets app.audit_purge = 'on'.
 */
export const auditEvents = pgTable("audit_event", {
  id: id(),
  schoolId: text("school_id").notNull(),
  actorId: text("actor_id").notNull(),
  actorRole: text("actor_role", { enum: [...ROLES, "system"] }).notNull(),
  action: text("action").notNull(),
  targetType: text("target_type").notNull(),
  targetId: text("target_id").notNull(),
  /** What happened, in words. Never a learner's name: that is looked up from target_user_id when shown. */
  summary: text("summary").notNull().default(""),
  targetUserId: text("target_user_id"),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
  at: ts("at").notNull().defaultNow(),
  seq: seq(),
}, (t) => [
  index("audit_event_school_at_idx").on(t.schoolId, t.at),
  index("audit_event_actor_idx").on(t.schoolId, t.actorId, t.action),
  index("audit_event_target_idx").on(t.targetType, t.targetId),
  oneOf("audit_event_actor_role_valid", t.actorRole, [...ROLES, "system"]),
]);

/** Transactional outbox. Payloads hold identifiers and operational metadata only. */
export const outboxEvents = pgTable("outbox_event", {
  id: id(),
  schoolId: text("school_id").notNull().references(() => schools.id),
  type: text("type").notNull(),
  schemaVersion: integer("schema_version").notNull().default(1),
  actorId: text("actor_id"),
  subjectId: text("subject_id"),
  sessionId: text("session_id"),
  /** Entity revision, so read models can ignore out-of-order events. */
  revision: integer("revision"),
  payload: jsonb("payload").$type<Record<string, string | number | boolean | null>>().notNull().default({}),
  occurredAt: ts("occurred_at").notNull().defaultNow(),
  availableAt: ts("available_at").notNull().defaultNow(),
  publishedAt: ts("published_at"),
  attemptCount: integer("attempt_count").notNull().default(0),
  seq: seq(),
}, (t) => [
  index("outbox_event_pending_idx").on(t.availableAt, t.occurredAt).where(sql`${t.publishedAt} is null`),
  index("outbox_event_school_idx").on(t.schoolId, t.occurredAt),
  index("outbox_event_subject_idx").on(t.subjectId),
]);

export const outboxReceipts = pgTable("outbox_receipt", {
  consumer: text("consumer").notNull(),
  eventId: text("event_id").notNull().references(() => outboxEvents.id, { onDelete: "cascade" }),
  processedAt: ts("processed_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.consumer, t.eventId] })]);

export const exportJobs = pgTable("export_job", {
  id: id(),
  schoolId: text("school_id").notNull().references(() => schools.id),
  classroomId: text("classroom_id"),
  requestedBy: text("requested_by").references(() => users.id, { onDelete: "set null" }),
  kind: text("kind", { enum: EXPORT_KINDS }).notNull(),
  /** Recorded data scope: date range, time zone, filters. */
  scope: jsonb("scope").$type<Record<string, unknown>>().notNull(),
  status: text("status", { enum: EXPORT_STATUSES }).notNull().default("queued"),
  objectKey: text("object_key"),
  expiresAt: ts("expires_at"),
  completedAt: ts("completed_at"),
  createdAt: createdAt(),
}, (t) => [
  foreignKey({ name: "export_job_classroom_fk", columns: [t.schoolId, t.classroomId], foreignColumns: [classrooms.schoolId, classrooms.id] }).onDelete("cascade"),
  unique("export_job_school_id_uq").on(t.schoolId, t.id),
  index("export_job_requester_idx").on(t.schoolId, t.requestedBy, t.createdAt),
  index("export_job_expiry_idx").on(t.expiresAt),
  oneOf("export_job_kind_valid", t.kind, EXPORT_KINDS),
  oneOf("export_job_status_valid", t.status, EXPORT_STATUSES),
]);

/** Which learners an export contains, so deletion can find and purge stored files. */
export const exportJobSubjects = pgTable("export_job_subject", {
  schoolId: text("school_id").notNull(),
  exportJobId: text("export_job_id").notNull(),
  studentId: text("student_id").notNull(),
}, (t) => [
  primaryKey({ columns: [t.exportJobId, t.studentId] }),
  foreignKey({ name: "export_job_subject_job_fk", columns: [t.schoolId, t.exportJobId], foreignColumns: [exportJobs.schoolId, exportJobs.id] }).onDelete("cascade"),
  foreignKey({ name: "export_job_subject_member_fk", columns: [t.schoolId, t.studentId], foreignColumns: [memberships.schoolId, memberships.userId] }).onDelete("cascade"),
  index("export_job_subject_student_idx").on(t.schoolId, t.studentId),
]);

/** Survives deletion of the learner: student_id has no foreign key and student_name is cleared on completion. */
export const dataRequests = pgTable("data_request", {
  id: id(),
  schoolId: text("school_id").notNull().references(() => schools.id),
  type: text("type", { enum: DATA_REQUEST_TYPES }).notNull(),
  status: text("status", { enum: DATA_REQUEST_STATUSES }).notNull().default("received"),
  studentId: text("student_id").notNull(),
  studentName: text("student_name"),
  requestedBy: text("requested_by").notNull(),
  verifiedBy: text("verified_by").references(() => users.id, { onDelete: "set null" }),
  retentionExceptions: jsonb("retention_exceptions").$type<{ record: string; reason: string; until: string }[]>().notNull().default([]),
  receipt: text("receipt"),
  completedAt: ts("completed_at"),
  createdAt: createdAt(),
  seq: seq(),
}, (t) => [
  index("data_request_school_idx").on(t.schoolId, t.status, t.createdAt),
  oneOf("data_request_type_valid", t.type, DATA_REQUEST_TYPES),
  oneOf("data_request_status_valid", t.status, DATA_REQUEST_STATUSES),
  check("data_request_completion", sql`${t.status} <> 'completed' or (${t.completedAt} is not null and ${t.receipt} is not null)`),
]);

export const rosterImports = pgTable("roster_import", {
  id: id(),
  schoolId: text("school_id").notNull(),
  classroomId: text("classroom_id").notNull(),
  uploadedBy: text("uploaded_by").references(() => users.id, { onDelete: "set null" }),
  status: text("status", { enum: ROSTER_IMPORT_STATUSES }).notNull().default("previewed"),
  sourceHash: text("source_hash").notNull(),
  /** classroom.roster_version at preview time. */
  rosterVersion: integer("roster_version").notNull(),
  result: jsonb("result").$type<{ created: number; updated: number; deactivated: number }>(),
  committedAt: ts("committed_at"),
  /** The uploaded file and its preview. They hold learner names: the worker empties them, and deletion removes them. */
  csv: text("csv").notNull().default(""),
  preview: jsonb("preview").$type<RosterPreview>(),
  createdAt: createdAt(),
  seq: seq(),
}, (t) => [
  foreignKey({ name: "roster_import_classroom_fk", columns: [t.schoolId, t.classroomId], foreignColumns: [classrooms.schoolId, classrooms.id] }).onDelete("cascade"),
  unique("roster_import_school_id_uq").on(t.schoolId, t.id),
  index("roster_import_classroom_idx").on(t.classroomId, t.createdAt),
  oneOf("roster_import_status_valid", t.status, ROSTER_IMPORT_STATUSES),
  check("roster_import_committed", sql`(${t.status} = 'committed') = (${t.committedAt} is not null and ${t.result} is not null)`),
]);

export const rosterImportRows = pgTable("roster_import_row", {
  schoolId: text("school_id").notNull(),
  importId: text("import_id").notNull(),
  line: integer("line").notNull(),
  externalId: text("external_id").notNull(),
  name: text("name").notNull(),
  grade: text("grade").notNull(),
  rosterStatus: text("roster_status").notNull(),
  action: text("action", { enum: ROSTER_ROW_ACTIONS }).notNull(),
  message: text("message"),
  studentId: text("student_id").references(() => users.id, { onDelete: "set null" }),
}, (t) => [
  primaryKey({ columns: [t.importId, t.line] }),
  foreignKey({ name: "roster_import_row_import_fk", columns: [t.schoolId, t.importId], foreignColumns: [rosterImports.schoolId, rosterImports.id] }).onDelete("cascade"),
  index("roster_import_row_external_idx").on(t.schoolId, t.externalId),
  oneOf("roster_import_row_action_valid", t.action, ROSTER_ROW_ACTIONS),
]);

/** Teacher requests already applied, so a repeated one returns the first answer. The id is `<user id>:<client key>`. */
export const idempotencyKeys = pgTable("idempotency_key", {
  id: id(),
  schoolId: text("school_id").notNull().references(() => schools.id),
  payloadHash: text("payload_hash").notNull(),
  /** Batch id returned to the client; the assignment rows are `<batch>:<student id>`. */
  assignmentId: text("assignment_id").notNull(),
  assigned: integer("assigned").notNull(),
  createdAt: createdAt(),
  seq: seq(),
}, (t) => [index("idempotency_key_school_idx").on(t.schoolId)]);
