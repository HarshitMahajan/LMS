/** Phase 2+ (families, billing, writing). School and household records stay separate. */
import { sql } from "drizzle-orm";
import { boolean, check, foreignKey, index, integer, jsonb, pgTable, text, unique, uniqueIndex } from "drizzle-orm/pg-core";
import { createdAt, id, oneOf, ts, updatedAt } from "./_shared";
import { memberships, users } from "./identity";

export const SUBJECTS = ["math", "ela"] as const;
export const ENTITLEMENT_KINDS = ["free_diagnostic", "monthly", "annual"] as const;
export const ENTITLEMENT_STATUSES = ["active", "past_due", "canceled", "refunded", "consumed", "expired"] as const;
export const DRAFT_STATUSES = ["draft", "submitted", "returned", "released"] as const;

export const households = pgTable("household", {
  id: id(),
  ownerUserId: text("owner_user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  billingCustomerRef: text("billing_customer_ref"),
  authorizedAt: ts("authorized_at"),
  noticeVersion: text("notice_version"),
  createdAt: createdAt(),
}, (t) => [unique("household_owner_uq").on(t.ownerUserId)]);

export const childProfiles = pgTable("child_profile", {
  id: id(),
  householdId: text("household_id").notNull().references(() => households.id, { onDelete: "cascade" }),
  displayName: text("display_name").notNull(),
  grade: integer("grade").notNull(),
  createdAt: createdAt(),
}, (t) => [
  unique("child_profile_household_uq").on(t.householdId, t.id),
  check("child_profile_grade_range", sql`${t.grade} between 0 and 12`),
]);

export const entitlements = pgTable("entitlement", {
  id: id(),
  householdId: text("household_id").notNull(),
  childProfileId: text("child_profile_id").notNull(),
  subject: text("subject", { enum: SUBJECTS }).notNull(),
  kind: text("kind", { enum: ENTITLEMENT_KINDS }).notNull(),
  status: text("status", { enum: ENTITLEMENT_STATUSES }).notNull(),
  providerSubscriptionRef: text("provider_subscription_ref"),
  currentPeriodEnd: ts("current_period_end"),
  cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  /** Sibling isolation: the child must belong to the paying household. */
  foreignKey({ name: "entitlement_child_fk", columns: [t.householdId, t.childProfileId], foreignColumns: [childProfiles.householdId, childProfiles.id] }).onDelete("cascade"),
  uniqueIndex("entitlement_one_free_uq").on(t.childProfileId, t.subject).where(sql`${t.kind} = 'free_diagnostic'`),
  index("entitlement_household_idx").on(t.householdId, t.status),
  oneOf("entitlement_subject_valid", t.subject, SUBJECTS),
  oneOf("entitlement_kind_valid", t.kind, ENTITLEMENT_KINDS),
  oneOf("entitlement_status_valid", t.status, ENTITLEMENT_STATUSES),
]);

/** Provider webhooks, deduplicated by provider event id. Kept (unlinked) after household deletion for accounting. */
export const billingEvents = pgTable("billing_event", {
  id: id(),
  provider: text("provider").notNull(),
  providerEventId: text("provider_event_id").notNull(),
  householdId: text("household_id").references(() => households.id, { onDelete: "set null" }),
  type: text("type").notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  processedAt: ts("processed_at"),
  createdAt: createdAt(),
}, (t) => [unique("billing_event_provider_uq").on(t.provider, t.providerEventId), index("billing_event_household_idx").on(t.householdId)]);

export const rubrics = pgTable("rubric", {
  id: id(),
  key: text("key").notNull(),
  version: integer("version").notNull(),
  title: text("title").notNull(),
  criteria: jsonb("criteria").$type<{ id: string; label: string; levels: string[] }[]>().notNull(),
  publishedAt: ts("published_at"),
  createdAt: createdAt(),
}, (t) => [unique("rubric_version_uq").on(t.key, t.version)]);

export const writingDrafts = pgTable("writing_draft", {
  id: id(),
  /** Exactly one owner: a school learner (school_id + student_id) or a household child. */
  schoolId: text("school_id"),
  studentId: text("student_id"),
  childProfileId: text("child_profile_id").references(() => childProfiles.id, { onDelete: "cascade" }),
  promptKey: text("prompt_key").notNull(),
  rubricId: text("rubric_id").references(() => rubrics.id),
  outline: text("outline"),
  body: text("body").notNull().default(""),
  revision: integer("revision").notNull().default(0),
  status: text("status", { enum: DRAFT_STATUSES }).notNull().default("draft"),
  feedback: jsonb("feedback").$type<{ criterionId: string; excerpt: string; note: string; level?: number }[]>().notNull().default([]),
  accommodations: jsonb("accommodations").$type<string[]>().notNull().default([]),
  releasedBy: text("released_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  foreignKey({ name: "writing_draft_member_fk", columns: [t.schoolId, t.studentId], foreignColumns: [memberships.schoolId, memberships.userId] }).onDelete("cascade"),
  index("writing_draft_student_idx").on(t.schoolId, t.studentId),
  index("writing_draft_child_idx").on(t.childProfileId),
  oneOf("writing_draft_status_valid", t.status, DRAFT_STATUSES),
  check("writing_draft_one_owner", sql`(${t.schoolId} is null) = (${t.studentId} is null) and num_nonnulls(${t.studentId}, ${t.childProfileId}) = 1`),
]);
