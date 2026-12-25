/** Single source of truth for enumerations. Zod contracts and Drizzle schemas both import these. */
export const ROLES = ["student", "teacher", "school_admin", "curriculum", "safety"] as const;
export const SESSION_PHASES = ["placement", "instruction", "practice", "check", "result", "corrective", "retention", "complete"] as const;
export const ASSIGNMENT_TYPES = ["placement", "skill"] as const;
export const ITEM_POOLS = ["practice", "check", "retention", "placement", "public"] as const;
export const RESPONSE_TYPES = ["multiple_choice", "whole_number", "fraction"] as const;
export const SKILL_STATUSES = ["not_started", "in_progress", "validated", "retained", "review_due"] as const;
export const FLAG_TYPES = ["struggle", "idle", "offline", "repeated_check_failure", "placement_review", "bank_exhausted"] as const;
export const FLAG_STATUSES = ["open", "acknowledged", "resolved"] as const;
export const PRESENCE = ["working", "idle", "offline", "not_started"] as const;
export const SAFETY_CATEGORIES = ["self_harm", "abuse", "violence", "other"] as const;
export const DATA_REQUEST_TYPES = ["access", "correction", "deletion"] as const;
export const DATA_REQUEST_STATUSES = ["received", "verified", "completed", "rejected"] as const;
export const CONFIDENCE = ["high", "medium", "low", "unknown"] as const;

export type Role = (typeof ROLES)[number];
export type SessionPhase = (typeof SESSION_PHASES)[number];
export type AssignmentType = (typeof ASSIGNMENT_TYPES)[number];
export type ItemPool = (typeof ITEM_POOLS)[number];
export type ResponseType = (typeof RESPONSE_TYPES)[number];
export type SkillStatus = (typeof SKILL_STATUSES)[number];
export type FlagType = (typeof FLAG_TYPES)[number];
export type FlagStatus = (typeof FLAG_STATUSES)[number];
export type Presence = (typeof PRESENCE)[number];
export type SafetyCategory = (typeof SAFETY_CATEGORIES)[number];
export type DataRequestType = (typeof DATA_REQUEST_TYPES)[number];
export type DataRequestStatus = (typeof DATA_REQUEST_STATUSES)[number];
export type Confidence = (typeof CONFIDENCE)[number];

/** Versioned pilot policy. Stored with every result. */
export const POLICY = {
  version: "pilot-2026.1",
  checkLength: 5,
  checkPass: 4,
  retentionLength: 3,
  retentionPass: 2,
  retentionMinDays: 7,
  retentionMaxDays: 14,
  struggleStreak: 3,
  idleSeconds: 120,
  failedChecksBeforeFlag: 2,
} as const;
