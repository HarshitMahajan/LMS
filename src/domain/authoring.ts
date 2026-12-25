/** Curriculum authoring: what a draft may hold and what the staff screens receive. Shared by server and screens. */
import { z } from "zod";
import type { Item, Skill } from "./curriculum";
import { ITEM_POOLS, RESPONSE_TYPES, type ItemPool } from "./enums";
import { isWellFormed, misconceptionFor } from "./rules/answers";
import type { ValidationResult } from "./rules/publish";

export const STRAND_NAMES = ["fractions", "ratios", "proportions"] as const;
export const FORM_NAMES = ["A", "B", "C"] as const;
export const MAX_IMPORT_BYTES = 3_000_000;
export const STANDARD_CODE = /^CCSS \d\.[A-Z]{1,3}\.[A-Z]\.\d[a-d]?$/;

const text = (label: string, min: number, max: number) =>
  z.string().trim().min(min, min <= 1 ? `Enter ${label}.` : `Write ${label} in at least ${min} characters.`).max(max, `Keep ${label} under ${max + 1} characters.`);

export const skillDraftSchema = z.strictObject({
  title: text("a title", 3, 120),
  objective: text("an objective", 10, 400),
  strand: z.enum(STRAND_NAMES),
  grade: z.number().int().min(1).max(12),
  standard: z.string().trim().max(40).regex(STANDARD_CODE, "Use a code such as CCSS 6.RP.A.3."),
  prerequisites: z.array(z.string().max(80)).max(10).refine((ids) => new Set(ids).size === ids.length, "A prerequisite is listed twice."),
  /** Used in the middle of a sentence, e.g. "unit rates". */
  shortName: text("a short name", 2, 80),
  /** One teacher-led activity for a small group. */
  miniLesson: text("a small-group activity", 10, 800),
  lesson: z.strictObject({
    intro: text("an introduction", 10, 1000),
    workedExample: z.strictObject({
      problem: text("the example problem", 5, 600),
      steps: z.array(text("the step", 1, 400)).min(1, "Add at least one step.").max(8),
      answer: text("the example answer", 1, 200),
    }),
    keyIdea: text("the key idea", 5, 500),
  }),
});

export const itemDraftSchema = z.strictObject({
  /** Given by the server. A published id is never reused for different content; empty means a new item. */
  id: z.string().max(120),
  pool: z.enum(ITEM_POOLS),
  form: z.enum(FORM_NAMES).optional(),
  band: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  family: text("a question family", 1, 160),
  prompt: text("the question", 3, 1000),
  responseType: z.enum(RESPONSE_TYPES),
  choices: z.array(z.strictObject({ id: z.string().max(8).regex(/^[a-z0-9]{1,8}$/, "Choice ids are short lowercase letters or digits."), label: text("the choice", 1, 300) })).min(2, "Add at least two choices.").max(6).optional(),
  answer: z.string().trim().min(1, "Set the correct answer.").max(40),
  explanation: text("an explanation", 3, 1000),
  misconceptions: z.record(z.string().trim().min(1, "Enter the wrong answer.").max(40), z.string().max(60).regex(/^[a-z0-9-]{2,60}$/, "Choose the mistake this answer shows."))
    .refine((wrong) => Object.keys(wrong).length <= 30, "List at most 30 wrong answers.").optional(),
  hints: z.array(text("the hint", 1, 500)).max(4),
  alternateExample: text("the different example", 3, 1000).optional(),
}).superRefine((item, context) => {
  const problem = (path: string, message: string) => context.addIssue({ code: "custom", path: [path], message });
  if ((item.pool === "check") !== Boolean(item.form)) problem("form", item.form ? "Only check questions belong to a form." : "Choose the check form.");
  const multiple = item.responseType === "multiple_choice";
  if (multiple !== Boolean(item.choices)) problem("choices", multiple ? "Add the choices." : "Only multiple choice questions have choices.");
  const ids = item.choices?.map((c) => c.id) ?? [];
  if (new Set(ids).size !== ids.length) problem("choices", "Two choices share an id.");
  if (new Set(item.choices?.map((c) => c.label.toLowerCase())).size !== ids.length) problem("choices", "Two choices say the same thing.");
  if (!isWellFormed(item.responseType, item.answer, ids)) {
    problem("answer", multiple ? "Mark one choice as correct." : item.responseType === "fraction" ? "Enter a fraction such as 3/4, or a whole number." : "Enter a whole number.");
    return;
  }
  for (const wrong of Object.keys(item.misconceptions ?? {})) {
    // Any number will do: some shipped whole-number questions map a fraction, which students cannot enter but does no harm.
    if (!isWellFormed(multiple ? "multiple_choice" : "fraction", wrong, ids)) problem("misconceptions", `"${wrong}" is not an answer a student could give.`);
    else if (misconceptionFor(item, wrong) === null) problem("misconceptions", `"${wrong}" is a correct answer.`);
  }
});

export const skillContentSchema = z.strictObject({
  skill: skillDraftSchema,
  items: z.array(itemDraftSchema).max(150),
  /** Labels for mistake codes this draft adds. Codes of the published release are already known. */
  labels: z.record(z.string().max(60).regex(/^[a-z0-9-]{2,60}$/), text("what the mistake is", 3, 160))
    .refine((labels) => Object.keys(labels).length <= 200, "Add at most 200 mistakes."),
});
export type SkillDraft = z.infer<typeof skillDraftSchema>;
export type ItemDraft = z.infer<typeof itemDraftSchema>;
export type SkillContent = z.infer<typeof skillContentSchema>;

const revision = z.number().int().min(0);
export const startDraftBody = z.object({ title: text("a title", 3, 120), note: z.string().trim().max(1000) });
export const draftDetailsBody = startDraftBody.extend({ revision });
export const draftRevisionBody = z.object({ revision });
export const saveSkillBody = z.object({ revision, content: skillContentSchema });
export const reviewBody = z.object({ revision, decision: z.enum(["approve", "return"]), comment: z.string().trim().max(1000) })
  .refine((b) => b.decision === "approve" || b.comment.length >= 3, { path: ["comment"], message: "Say what needs to change." });
export const retireBody = z.object({ reason: text("the reason", 5, 300) });

export const importBody = z.object({ revision, file: z.string().max(MAX_IMPORT_BYTES * 2) });

export const FILE_FORMAT = "keystone-curriculum-draft";
export const draftFileSchema = z.object({
  format: z.literal(FILE_FORMAT, "This is not a Keystone draft file."),
  version: z.literal(1, "This file comes from a different version of Keystone."),
  title: z.string().max(200).optional(),
  baseReleaseId: z.string().max(120).optional(),
  skills: z.array(z.strictObject({ id: z.string().min(1).max(80), ...skillContentSchema.shape })).min(1, "The file has no skills.").max(200),
});
export type DraftFile = z.infer<typeof draftFileSchema>;
export interface ImportProblem { where: string; message: string }

/* ---------- what the screens receive ---------- */

export const REVIEW_STATUSES = ["editing", "submitted", "approved", "returned"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export interface Publishing {
  allowed: boolean;
  /** Who may publish here, in one sentence. */
  message: string;
  /** What an operator adds to CURRICULUM_PUBLISHERS. */
  accountId: string;
}

export interface FieldChange { field: string; before: string | null; after: string | null }
export interface ItemChange { kind: "added" | "removed" | "edited"; id: string; previousId: string | null; pool: ItemPool; form: string | null; prompt: string; fields: FieldChange[] }
export interface SkillChange { skillId: string; title: string; kind: "added" | "removed" | "edited"; fields: FieldChange[]; items: ItemChange[]; reordered: boolean }

export interface DraftSkillRow {
  id: string; title: string; standard: string;
  status: ReviewStatus | "unchanged";
  updatedBy: string | null; updatedAt: string | null; comment: string | null; reviewedBy: string | null;
  /** The signed-in person may approve this one now. */
  canReview: boolean;
}
export interface DraftOverview {
  current: { id: string; title: string };
  publishing: Publishing;
  /** Other people in this school who could review. */
  otherReviewers: number;
  draft: {
    id: string; title: string; note: string; revision: number; baseReleaseId: string; outdated: boolean;
    createdBy: string; createdAt: string; updatedAt: string;
    skills: DraftSkillRow[];
    validation: ValidationResult[];
    /** Everything that still stops a publish, in plain words. Empty means it can be published. */
    blockers: string[];
  } | null;
}
export interface DraftSkillView {
  id: string; draftId: string; draftTitle: string; revision: number; status: ReviewStatus | "unchanged";
  content: SkillContent;
  changes: SkillChange | null;
  checks: ValidationResult[];
  /** Every skill in the release, for choosing prerequisites. */
  skills: { id: string; title: string }[];
  /** Every known mistake code. */
  mistakes: Record<string, string>;
  review: {
    authors: string[]; submittedBy: string | null; submittedAt: string | null; reviewedBy: string | null; reviewedAt: string | null; comment: string | null;
    canReview: boolean;
    /** Why the signed-in person cannot review a submitted skill. */
    blocked: string | null;
  };
  /** Set when saving would make the signed-in person an author of someone else's unreviewed work. */
  coauthorWarning: string | null;
}
export interface ImportResult { imported: string[]; unchanged: number; problems: ImportProblem[]; totalProblems: number }

/** Exactly what a student's browser would be sent. No key, hint, explanation or family. */
export interface StudentPreview {
  title: string; objective: string; lesson: Skill["lesson"];
  items: { id: string; pool: ItemPool; form: string | null; prompt: string; responseType: Item["responseType"]; choices?: Item["choices"] }[];
}
export interface ReleaseSummary {
  id: string; title: string; note: string; publishedAt: string; publishedBy: string; baseReleaseId: string | null; current: boolean;
  validation: ValidationResult[]; retirements: { itemId: string; reason: string; at: string }[];
}
export interface ReleaseComparison { from: { id: string; title: string }; to: { id: string; title: string }; skills: SkillChange[]; newMistakes: string[] }
