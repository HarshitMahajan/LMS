/**
 * Curriculum content. Not tenant-scoped. Rows belonging to a published release are frozen by triggers
 * (see the invariants migration). Answer keys live only in item_answer_key.
 */
import { sql } from "drizzle-orm";
import { check, foreignKey, index, integer, jsonb, pgTable, primaryKey, text, unique, uniqueIndex, type AnyPgColumn } from "drizzle-orm/pg-core";
import type { SkillContent } from "../../domain/authoring";
import type { Item, Skill } from "../../domain/curriculum";
import { ITEM_POOLS, RESPONSE_TYPES } from "../../domain/enums";
import { createdAt, id, oneOf, seq, ts, updatedAt } from "./_shared";
import { schools, users } from "./identity";

export const RELEASE_STATUSES = ["draft", "published", "retired"] as const;
export const PREREQUISITE_KINDS = ["hard", "recommended"] as const;
export const ITEM_STATUSES = ["draft", "approved", "retired"] as const;
export const CHECK_FORMS = ["A", "B", "C"] as const;

export const frameworkVersions = pgTable("framework_version", {
  id: id(),
  code: text("code").notNull(),
  name: text("name").notNull(),
  jurisdiction: text("jurisdiction").notNull(),
  version: text("version").notNull(),
  createdAt: createdAt(),
}, (t) => [unique("framework_version_uq").on(t.code, t.jurisdiction, t.version)]);

export const standards = pgTable("standard", {
  id: id(),
  frameworkVersionId: text("framework_version_id").notNull().references(() => frameworkVersions.id),
  code: text("code").notNull(),
  description: text("description"),
  grade: integer("grade"),
}, (t) => [unique("standard_code_uq").on(t.frameworkVersionId, t.code)]);

export const curriculumReleases = pgTable("curriculum_release", {
  id: id(),
  title: text("title").notNull(),
  frameworkVersionId: text("framework_version_id").notNull().references(() => frameworkVersions.id),
  status: text("status", { enum: RELEASE_STATUSES }).notNull().default("draft"),
  publishedAt: ts("published_at"),
  publishedBy: text("published_by").references(() => users.id, { onDelete: "set null" }),
  /** Publish-time validator output (acyclic graph, pool coverage, standards). */
  validation: jsonb("validation").$type<{ check: string; passed: boolean; detail: string }[]>().notNull().default([]),
  /** The release a staff-authored one was edited from. Null for releases that ship with the app. */
  baseReleaseId: text("base_release_id").references((): AnyPgColumn => curriculumReleases.id),
  note: text("note").notNull().default(""),
  /** Items withdrawn after the publish, with the reason. May only grow; item_version.status mirrors it. */
  retirements: jsonb("retirements").$type<{ itemId: string; reason: string; at: string; by: string }[]>().notNull().default([]),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  oneOf("curriculum_release_status_valid", t.status, RELEASE_STATUSES),
  check("curriculum_release_published_at", sql`${t.status} = 'draft' or ${t.publishedAt} is not null`),
]);

/** Stable skill identity across releases ("ratio-scale"). Mastery is tracked against this key. */
export const skills = pgTable("skill", {
  key: text("key").primaryKey(),
  createdAt: createdAt(),
});

export const skillVersions = pgTable("skill_version", {
  id: id(),
  releaseId: text("release_id").notNull().references(() => curriculumReleases.id, { onDelete: "cascade" }),
  skillKey: text("skill_key").notNull().references(() => skills.key),
  position: integer("position").notNull(),
  /** Not a CHECK: new releases may add strands. */
  strand: text("strand").$type<Skill["strand"]>().notNull(),
  title: text("title").notNull(),
  objective: text("objective").notNull(),
  grade: integer("grade").notNull(),
  lesson: jsonb("lesson").$type<Skill["lesson"]>().notNull(),
  miniLesson: text("mini_lesson"),
  shortName: text("short_name"),
}, (t) => [
  unique("skill_version_release_key_uq").on(t.releaseId, t.skillKey),
  unique("skill_version_release_id_uq").on(t.releaseId, t.id),
  index("skill_version_key_idx").on(t.skillKey),
]);

export const skillStandards = pgTable("skill_standard", {
  skillVersionId: text("skill_version_id").notNull().references(() => skillVersions.id, { onDelete: "cascade" }),
  standardId: text("standard_id").notNull().references(() => standards.id),
}, (t) => [primaryKey({ columns: [t.skillVersionId, t.standardId] }), index("skill_standard_standard_idx").on(t.standardId)]);

/** Both ends must belong to the same release. Self-edges and hard cycles are rejected by the database. */
export const prerequisiteEdges = pgTable("prerequisite_edge", {
  releaseId: text("release_id").notNull(),
  skillVersionId: text("skill_version_id").notNull(),
  prerequisiteSkillVersionId: text("prerequisite_skill_version_id").notNull(),
  kind: text("kind", { enum: PREREQUISITE_KINDS }).notNull().default("hard"),
}, (t) => [
  primaryKey({ name: "prerequisite_edge_pk", columns: [t.skillVersionId, t.prerequisiteSkillVersionId] }),
  foreignKey({ name: "prerequisite_edge_skill_fk", columns: [t.releaseId, t.skillVersionId], foreignColumns: [skillVersions.releaseId, skillVersions.id] }).onDelete("cascade"),
  foreignKey({ name: "prerequisite_edge_prereq_fk", columns: [t.releaseId, t.prerequisiteSkillVersionId], foreignColumns: [skillVersions.releaseId, skillVersions.id] }).onDelete("cascade"),
  index("prerequisite_edge_prereq_idx").on(t.prerequisiteSkillVersionId),
  index("prerequisite_edge_release_idx").on(t.releaseId),
  check("prerequisite_edge_no_self", sql`${t.skillVersionId} <> ${t.prerequisiteSkillVersionId}`),
  oneOf("prerequisite_edge_kind_valid", t.kind, PREREQUISITE_KINDS),
]);

export const misconceptions = pgTable("misconception", {
  releaseId: text("release_id").notNull().references(() => curriculumReleases.id, { onDelete: "cascade" }),
  code: text("code").notNull(),
  label: text("label").notNull(),
}, (t) => [primaryKey({ columns: [t.releaseId, t.code] })]);

export const itemFamilies = pgTable("item_family", {
  id: id(),
  skillKey: text("skill_key").notNull().references(() => skills.key),
  description: text("description"),
}, (t) => [index("item_family_skill_idx").on(t.skillKey)]);

/** Student-safe item content only. No answer, explanation, hints or misconception map here. */
export const itemVersions = pgTable("item_version", {
  id: id(),
  releaseId: text("release_id").notNull(),
  skillVersionId: text("skill_version_id").notNull(),
  itemKey: text("item_key").notNull(),
  familyId: text("family_id").notNull().references(() => itemFamilies.id),
  pool: text("pool", { enum: ITEM_POOLS }).notNull(),
  form: text("form", { enum: CHECK_FORMS }),
  band: integer("band").notNull(),
  sequence: integer("sequence").notNull().default(0),
  responseType: text("response_type", { enum: RESPONSE_TYPES }).notNull(),
  prompt: text("prompt").notNull(),
  choices: jsonb("choices").$type<Item["choices"]>(),
  accessibility: jsonb("accessibility").$type<{ spokenPrompt?: string }>(),
  provenance: text("provenance"),
  status: text("status", { enum: ITEM_STATUSES }).notNull().default("draft"),
  createdAt: createdAt(),
}, (t) => [
  foreignKey({ name: "item_version_skill_fk", columns: [t.releaseId, t.skillVersionId], foreignColumns: [skillVersions.releaseId, skillVersions.id] }).onDelete("cascade"),
  unique("item_version_release_key_uq").on(t.releaseId, t.itemKey),
  unique("item_version_release_id_uq").on(t.releaseId, t.id),
  index("item_version_pool_idx").on(t.skillVersionId, t.pool, t.form, t.band),
  index("item_version_family_idx").on(t.familyId),
  oneOf("item_version_pool_valid", t.pool, ITEM_POOLS),
  oneOf("item_version_form_valid", t.form, CHECK_FORMS),
  oneOf("item_version_response_type_valid", t.responseType, RESPONSE_TYPES),
  oneOf("item_version_status_valid", t.status, ITEM_STATUSES),
  check("item_version_band_range", sql`${t.band} between 1 and 4`),
  check("item_version_form_only_checks", sql`(${t.pool} = 'check') = (${t.form} is not null)`),
  check("item_version_choices_match_type", sql`(${t.responseType} = 'multiple_choice') = (${t.choices} is not null)`),
]);

/** Segregated answer keys. Readable only by the scorer (system context) and curriculum staff. */
export const itemAnswerKeys = pgTable("item_answer_key", {
  itemVersionId: text("item_version_id").primaryKey().references(() => itemVersions.id, { onDelete: "cascade" }),
  answer: text("answer").notNull(),
  explanation: text("explanation").notNull(),
  misconceptions: jsonb("misconceptions").$type<Record<string, string>>().notNull().default({}),
  hints: jsonb("hints").$type<string[]>().notNull().default([]),
  alternateExample: text("alternate_example"),
});

/** One row, id "current": the release every school is served. Moving it is what publishes. */
export const curriculumHeads = pgTable("curriculum_head", {
  id: text("id").primaryKey(),
  releaseId: text("release_id").notNull().references(() => curriculumReleases.id),
  /** Counts publishes and retirements, so running servers notice either. */
  revision: integer("revision").notNull().default(1),
  updatedAt: updatedAt(),
}, (t) => [check("curriculum_head_single", sql`${t.id} = 'current'`)]);

export const CURRICULUM_DRAFT_STATUSES = ["open", "published", "discarded"] as const;
export const REVIEW_STATUSES = ["editing", "submitted", "approved", "returned"] as const;

/** Proposed changes to the shared curriculum. Belongs to the school whose staff write it. */
export const curriculumDrafts = pgTable("curriculum_draft", {
  id: id(),
  seq: seq(),
  schoolId: text("school_id").notNull().references(() => schools.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  note: text("note").notNull().default(""),
  baseReleaseId: text("base_release_id").notNull().references(() => curriculumReleases.id),
  status: text("status", { enum: CURRICULUM_DRAFT_STATUSES }).notNull().default("open"),
  revision: integer("revision").notNull().default(1),
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  publishedReleaseId: text("published_release_id").references(() => curriculumReleases.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  unique("curriculum_draft_school_id_uq").on(t.schoolId, t.id),
  uniqueIndex("curriculum_draft_one_open_uq").on(t.schoolId).where(sql`${t.status} = 'open'`),
  oneOf("curriculum_draft_status_valid", t.status, CURRICULUM_DRAFT_STATUSES),
  check("curriculum_draft_published", sql`(${t.status} = 'published') = (${t.publishedReleaseId} is not null)`),
]);

/** One changed skill of a draft with its review. Holds answer keys, so only curriculum staff may read it. */
export const curriculumDraftSkills = pgTable("curriculum_draft_skill", {
  id: text("id").primaryKey(),
  seq: seq(),
  schoolId: text("school_id").notNull(),
  draftId: text("draft_id").notNull(),
  skillKey: text("skill_key").notNull().references(() => skills.key),
  revision: integer("revision").notNull(),
  content: jsonb("content").$type<SkillContent>().notNull(),
  status: text("status", { enum: REVIEW_STATUSES }).notNull(),
  authors: jsonb("authors").$type<string[]>().notNull(),
  submittedBy: text("submitted_by").references(() => users.id, { onDelete: "set null" }),
  submittedAt: ts("submitted_at"),
  reviewedBy: text("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  reviewedAt: ts("reviewed_at"),
  comment: text("comment"),
  updatedBy: text("updated_by").references(() => users.id, { onDelete: "set null" }),
  updatedAt: updatedAt(),
}, (t) => [
  foreignKey({ name: "curriculum_draft_skill_draft_fk", columns: [t.schoolId, t.draftId], foreignColumns: [curriculumDrafts.schoolId, curriculumDrafts.id] }).onDelete("cascade"),
  unique("curriculum_draft_skill_uq").on(t.draftId, t.skillKey),
  oneOf("curriculum_draft_skill_status_valid", t.status, REVIEW_STATUSES),
  // The rule the review rests on, also when a service has a mistake in it.
  check("curriculum_draft_skill_independent", sql`${t.status} <> 'approved' or ${t.reviewedBy} is null or not jsonb_exists(${t.authors}, ${t.reviewedBy})`),
]);
