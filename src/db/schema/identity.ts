/** Identity and tenancy. The school is the tenant boundary. */
import { sql } from "drizzle-orm";
import { boolean, check, foreignKey, index, integer, jsonb, pgTable, text, unique, uniqueIndex } from "drizzle-orm/pg-core";
import { ROLES } from "../../domain/enums";
import { createdAt, id, oneOf, seq, ts, updatedAt } from "./_shared";

export const MEMBERSHIP_STATUSES = ["active", "inactive"] as const;
export const ENROLLMENT_ROLES = ["student", "teacher"] as const;
export const AUTHORIZATION_KINDS = ["school_agreement", "guardian_consent", "staff_access", "support_access"] as const;

export const organizations = pgTable("organization", {
  id: id(),
  name: text("name").notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const schools = pgTable("school", {
  id: id(),
  organizationId: text("organization_id").notNull().references(() => organizations.id),
  name: text("name").notNull(),
  /** IANA zone used for school weeks, reports and CSV. */
  timeZone: text("time_zone").notNull().default("America/New_York"),
  seq: seq(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("school_organization_idx").on(t.organizationId)]);

/** Named app_user because "user" is reserved in Postgres. */
export const users = pgTable("app_user", {
  id: id(),
  /** Null only for household adults (phase 2). */
  organizationId: text("organization_id").references(() => organizations.id),
  name: text("name").notNull(),
  email: text("email"),
  grade: integer("grade"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex("app_user_email_uq").on(sql`lower(${t.email})`),
  index("app_user_organization_idx").on(t.organizationId),
  check("app_user_grade_range", sql`${t.grade} between 0 and 12`),
]);

/**
 * One row per person per school. Learner data references (school_id, user_id) here, which makes
 * cross-tenant rows impossible. Removal sets status = inactive; rows are deleted only by verified deletion.
 */
export const memberships = pgTable("membership", {
  id: id(),
  schoolId: text("school_id").notNull().references(() => schools.id),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: text("role", { enum: ROLES }).notNull(),
  status: text("status", { enum: MEMBERSHIP_STATUSES }).notNull().default("active"),
  seq: seq(),
  endedAt: ts("ended_at"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  unique("membership_school_user_uq").on(t.schoolId, t.userId),
  index("membership_user_idx").on(t.userId),
  index("membership_school_role_idx").on(t.schoolId, t.role, t.status),
  oneOf("membership_role_valid", t.role, ROLES),
  oneOf("membership_status_valid", t.status, MEMBERSHIP_STATUSES),
]);

export const classrooms = pgTable("classroom", {
  id: id(),
  schoolId: text("school_id").notNull().references(() => schools.id),
  name: text("name").notNull(),
  grade: integer("grade").notNull(),
  period: text("period").notNull(),
  /** Bumped on every change in the class. Signals live class views that something moved. */
  rosterVersion: integer("roster_version").notNull().default(0),
  /** Short code students type at sign-in, before the school is known, so it is unique across schools. */
  joinCode: text("join_code"),
  archivedAt: ts("archived_at"),
  seq: seq(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  unique("classroom_join_code_uq").on(t.joinCode),
  unique("classroom_school_id_uq").on(t.schoolId, t.id),
  check("classroom_grade_range", sql`${t.grade} between 0 and 12`),
]);

export const enrollments = pgTable("enrollment", {
  id: id(),
  schoolId: text("school_id").notNull(),
  classroomId: text("classroom_id").notNull(),
  userId: text("user_id").notNull(),
  role: text("role", { enum: ENROLLMENT_ROLES }).notNull(),
  /** Order of teachers in a class; the first is shown as the class teacher. */
  position: integer("position").notNull().default(0),
  startedAt: ts("started_at").notNull().defaultNow(),
  endedAt: ts("ended_at"),
  seq: seq(),
}, (t) => [
  foreignKey({ name: "enrollment_classroom_fk", columns: [t.schoolId, t.classroomId], foreignColumns: [classrooms.schoolId, classrooms.id] }).onDelete("cascade"),
  foreignKey({ name: "enrollment_member_fk", columns: [t.schoolId, t.userId], foreignColumns: [memberships.schoolId, memberships.userId] }).onDelete("cascade"),
  uniqueIndex("enrollment_active_uq").on(t.classroomId, t.userId).where(sql`${t.endedAt} is null`),
  index("enrollment_user_idx").on(t.schoolId, t.userId),
  index("enrollment_classroom_idx").on(t.classroomId, t.role),
  oneOf("enrollment_role_valid", t.role, ENROLLMENT_ROLES),
  check("enrollment_dates_ordered", sql`${t.endedAt} >= ${t.startedAt}`),
]);

/** School-scoped external identifiers (CSV external_id, rostering provider, SSO subject). */
export const externalIdentities = pgTable("external_identity", {
  id: id(),
  schoolId: text("school_id").notNull(),
  userId: text("user_id").notNull(),
  provider: text("provider").notNull().default("csv"),
  externalId: text("external_id").notNull(),
  createdAt: createdAt(),
}, (t) => [
  foreignKey({ name: "external_identity_member_fk", columns: [t.schoolId, t.userId], foreignColumns: [memberships.schoolId, memberships.userId] }).onDelete("cascade"),
  unique("external_identity_external_uq").on(t.schoolId, t.provider, t.externalId),
  unique("external_identity_user_uq").on(t.schoolId, t.provider, t.userId),
]);

/** Who authorized what. A null subject means the authorization covers the whole school. */
export const accessAuthorizations = pgTable("access_authorization", {
  id: id(),
  schoolId: text("school_id").notNull().references(() => schools.id),
  subjectUserId: text("subject_user_id").references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: AUTHORIZATION_KINDS }).notNull(),
  grantedByName: text("granted_by_name").notNull(),
  documentRef: text("document_ref"),
  scope: jsonb("scope").$type<Record<string, unknown>>().notNull().default({}),
  grantedAt: ts("granted_at").notNull().defaultNow(),
  expiresAt: ts("expires_at"),
  revokedAt: ts("revoked_at"),
  seq: seq(),
}, (t) => [
  index("access_authorization_school_idx").on(t.schoolId, t.subjectUserId),
  oneOf("access_authorization_kind_valid", t.kind, AUTHORIZATION_KINDS),
]);

export const accommodations = pgTable("accommodation", {
  id: id(),
  schoolId: text("school_id").notNull(),
  studentId: text("student_id").notNull(),
  code: text("code").notNull(),
  label: text("label").notNull(),
  position: integer("position").notNull().default(0),
  settings: jsonb("settings").$type<Record<string, unknown>>().notNull().default({}),
  appliesToAssessment: boolean("applies_to_assessment").notNull().default(true),
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  endedAt: ts("ended_at"),
}, (t) => [
  foreignKey({ name: "accommodation_member_fk", columns: [t.schoolId, t.studentId], foreignColumns: [memberships.schoolId, memberships.userId] }).onDelete("cascade"),
  uniqueIndex("accommodation_active_uq").on(t.schoolId, t.studentId, t.code).where(sql`${t.endedAt} is null`),
]);
