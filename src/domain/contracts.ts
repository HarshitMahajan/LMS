/**
 * HTTP contract between the web app and the backend. The mock backend in src/server implements it today;
 * a real backend only has to return these same shapes. Request bodies are Zod schemas (validated server-side),
 * responses are types inferred from Zod so both sides stay in step.
 */
import { z } from "zod";
import {
  ASSIGNMENT_TYPES, CONFIDENCE, DATA_REQUEST_STATUSES, DATA_REQUEST_TYPES, FLAG_STATUSES, FLAG_TYPES, PRESENCE,
  RESPONSE_TYPES, ROLES, SAFETY_CATEGORIES, SESSION_PHASES, SKILL_STATUSES,
} from "./enums";

const iso = z.string();
/** Ids in requests. Every text in a request has a maximum; tests/security checks that. */
const id = z.string().max(120);
/** Chosen by the client to recognise a repeated request. */
const requestKey = z.string().min(8).max(100);

export const userSchema = z.object({
  id: z.string(), name: z.string(), role: z.enum(ROLES), email: z.string().optional(), grade: z.number().optional(),
  schoolId: z.string(), classIds: z.array(z.string()), active: z.boolean(),
});
/** `demo`: this is the synthetic school with demo sign-in on, so the person may switch to another role. */
export const meSchema = z.object({ user: userSchema, schoolName: z.string(), demo: z.boolean() });

export const skillRefSchema = z.object({ id: z.string(), title: z.string(), standard: z.string(), grade: z.number(), strand: z.string() });

/* ---------- student ---------- */
export const todaySchema = z.object({
  state: z.enum(["no_assignment", "placement_new", "resume", "ready_for_check", "corrective", "result", "retention_due", "all_done"]),
  sessionId: z.string().nullable(),
  phase: z.enum(SESSION_PHASES).nullable(),
  skill: skillRefSchema.nullable(),
  goalSkill: skillRefSchema.nullable(),
  /** Plain-language reason shown to the student. */
  reason: z.string(),
  actionLabel: z.string().nullable(),
  queuedPrerequisite: z.boolean(),
  dueDate: iso.nullable(),
});

export const skillProgressSchema = z.object({
  skill: skillRefSchema, status: z.enum(SKILL_STATUSES), prerequisites: z.array(z.string()),
  validatedAt: iso.nullable(), retentionDueAt: iso.nullable(), lastScore: z.string().nullable(),
  /** The delayed sample is meant to be finished by this date. Later is still allowed and is reported as late. */
  retentionClosesAt: iso.nullable().optional(), retainedAt: iso.nullable().optional(),
});
export const progressSchema = z.object({
  skills: z.array(skillProgressSchema), validatedCount: z.number(), activeMinutesThisWeek: z.number(),
  history: z.array(z.object({ id: z.string(), at: iso, label: z.string(), detail: z.string() })),
});

/** Item as sent to a student: no answer, no hints, no misconception map. */
export const studentItemSchema = z.object({
  id: z.string(), prompt: z.string(), responseType: z.enum(RESPONSE_TYPES),
  choices: z.array(z.object({ id: z.string(), label: z.string() })).optional(),
});
export const tutorMessageSchema = z.object({
  id: z.string(), role: z.enum(["student", "tutor"]), text: z.string(), at: iso,
  source: z.enum(["authored", "model", "safety"]).optional(),
});
export const sessionSchema = z.object({
  id: z.string(),
  phase: z.enum(SESSION_PHASES),
  revision: z.number(),
  skill: skillRefSchema.nullable(),
  objective: z.string().nullable(),
  lesson: z.object({ intro: z.string(), workedExample: z.object({ problem: z.string(), steps: z.array(z.string()), answer: z.string() }), keyIdea: z.string() }).nullable(),
  /** Current item. In placement and practice only this one is set. */
  item: studentItemSchema.nullable(),
  /** In check/retention all items of the pinned form are listed so the student can navigate. Empty otherwise. */
  items: z.array(studentItemSchema),
  /** Saved answers keyed by item id. Never includes correctness during placement/check/retention. */
  answers: z.record(z.string(), z.string()),
  /** Zero-based count of items completed (placement/practice) or answered (check/retention). */
  position: z.number(),
  total: z.number(),
  tutorAllowed: z.boolean(),
  transcript: z.array(tutorMessageSchema),
  /** Pinned to this work, so a later change to the student's record does not rewrite it. */
  accommodations: z.array(z.string()).optional(),
  /** False once practice is finished and every check form has been used: the teacher decides what comes next. */
  checkAvailable: z.boolean().optional(),
  /** Set for a short prerequisite check, which looks like placement but only decides where to start. */
  probe: z.boolean().optional(),
  result: z.object({
    score: z.number(), total: z.number(), outcome: z.enum(["validated", "continue_practice", "needs_support", "retained", "review_due", "placed"]),
    headline: z.string(), detail: z.string(), policyVersion: z.string(), submittedAt: iso,
    review: z.array(z.object({ itemId: z.string(), prompt: z.string(), yourAnswer: z.string(), correct: z.boolean(), explanation: z.string() })),
  }).nullable(),
});

export const respondBody = z.object({
  requestId: requestKey, itemId: id, answer: z.string().max(40), unsure: z.boolean().optional(), revision: z.number(),
});
export const respondResultSchema = z.object({
  accepted: z.boolean(),
  /** Only populated in guided practice. */
  feedback: z.object({ correct: z.boolean(), message: z.string() }).nullable(),
  session: sessionSchema,
});
export const tutorBody = z.object({ requestId: requestKey, intent: z.enum(["hint", "example", "message"]), message: z.string().max(500).optional() });

/* ---------- teacher ---------- */
export const classSummarySchema = z.object({
  id: z.string(), name: z.string(), grade: z.number(), period: z.string(), studentCount: z.number(), openFlags: z.number(),
});
export const flagSchema = z.object({
  id: z.string(), type: z.enum(FLAG_TYPES), status: z.enum(FLAG_STATUSES), studentId: z.string(), studentName: z.string(),
  title: z.string(), reason: z.string(), openedAt: iso, lastSignalAt: iso, skillTitle: z.string().nullable(), note: z.string().nullable(),
  /** After repeated unsuccessful checks: the prerequisite worth revisiting, if the skill has one. */
  suggestedSkill: skillRefSchema.nullable().optional(),
  /** The suggested skill is already validated, so assigning it means a review that starts there. */
  suggestedIsReview: z.boolean().optional(),
});
/** One student's assignment. Staff only: the override reason is never sent to students. */
export const assignmentSchema = z.object({
  id: z.string(), studentId: z.string(), studentName: z.string(), type: z.enum(ASSIGNMENT_TYPES), skill: skillRefSchema.nullable(),
  dueDate: iso.nullable(), createdAt: iso, overrideReason: z.string().nullable(), overdue: z.boolean(),
});
export const assignmentChangeBody = z.object({
  assignmentIds: z.array(id).min(1).max(200), action: z.enum(["cancel", "due_date"]),
  /** Null or absent removes the due date. */
  dueDate: z.string().max(40).nullable().optional(),
});
export const assignmentChangeSchema = z.object({ changed: z.number() });
export const rosterRowSchema = z.object({
  studentId: z.string(), name: z.string(), grade: z.number(), presence: z.enum(PRESENCE), phase: z.enum(SESSION_PHASES).nullable(),
  skillTitle: z.string().nullable(), goalTitle: z.string().nullable(), lastActivityAt: iso.nullable(), openFlags: z.number(),
  validatedCount: z.number(), activeMinutesThisWeek: z.number(),
});
export const classDetailSchema = z.object({
  id: z.string(), name: z.string(), grade: z.number(), period: z.string(),
  roster: z.array(rosterRowSchema),
  /** Open and acknowledged flags only. */
  flags: z.array(flagSchema),
  counts: z.object({ working: z.number(), idle: z.number(), offline: z.number(), notStarted: z.number() }),
  skills: z.array(skillRefSchema), generatedAt: iso,
});
export const learnerDetailSchema = z.object({
  student: userSchema,
  presence: z.enum(PRESENCE),
  currentPhase: z.enum(SESSION_PHASES).nullable(),
  pathReason: z.string().nullable(),
  goal: skillRefSchema.nullable(),
  placement: z.array(z.object({ strand: z.string(), band: z.number().nullable(), confidence: z.enum(CONFIDENCE), observations: z.number(), advice: z.string().optional() })),
  skills: z.array(skillProgressSchema),
  timeline: z.array(z.object({ id: z.string(), at: iso, type: z.string(), label: z.string(), detail: z.string() })),
  transcript: z.array(tutorMessageSchema),
  flags: z.array(flagSchema),
  accommodations: z.array(z.string()),
  /** Staff only and absent from the printable summary. */
  overrideReason: z.string().nullable().optional(),
  assignments: z.array(assignmentSchema).optional(),
  /** Every independent check and delayed sample, with the conditions it was taken under. */
  checks: z.array(z.object({
    id: z.string(), kind: z.enum(["check", "retention"]), skillTitle: z.string(), standard: z.string(), form: z.string().nullable(),
    /** Null while the student is still working on it. */
    submittedAt: iso.nullable(), score: z.number().nullable(), answered: z.number(), total: z.number(),
    outcome: z.enum(["validated", "continue_practice", "needs_support", "retained", "review_due"]).nullable(),
    accommodations: z.array(z.string()), policyVersion: z.string(), releaseId: z.string(),
  })).optional(),
  /** Latest guided-practice answers, newest first. */
  recentAnswers: z.array(z.object({
    id: z.string(), at: iso, skillTitle: z.string(), prompt: z.string(), answer: z.string(), correct: z.boolean(), mistake: z.string().nullable(),
  })).optional(),
});
export const assignBody = z.object({
  type: z.enum(ASSIGNMENT_TYPES), skillId: id.optional(), studentIds: z.array(id).min(1).max(500),
  dueDate: z.string().max(40).optional(), overrideReason: z.string().max(300).optional(), idempotencyKey: requestKey,
});
export const assignResultSchema = z.object({ assignmentId: z.string(), assigned: z.number(), replayed: z.boolean(), notes: z.array(z.string()).optional() });
export const flagActionBody = z.object({ note: z.string().max(300).optional() });
export const groupSchema = z.object({
  skill: skillRefSchema, students: z.array(z.object({ id: z.string(), name: z.string() })), sharedMisconception: z.string().nullable(), miniLesson: z.string(),
});
export const reportSchema = z.object({
  classId: z.string(), className: z.string(), from: iso, to: iso, timeZone: z.string(), eligible: z.number(),
  /** Weekly measure for the latest complete school week in the range, or the latest week if none is complete. */
  participation: z.object({ count: z.number(), rate: z.number(), eligible: z.number(), weekStart: z.string().nullable(), weekEnd: z.string().nullable(), complete: z.boolean() }),
  /** Finished placement by the end of the day of their second session. `finished` also counts later completions. */
  placement: z.object({ count: z.number(), rate: z.number(), finished: z.number() }),
  weeks: z.array(z.object({
    start: z.string(), end: z.string(), complete: z.boolean(), eligible: z.number(), participated: z.number(), progressed: z.number(), absent: z.number(),
  })),
  /** Kept apart so that a gap in the data is never read as a result. */
  gaps: z.object({ noActivity: z.number(), leftClass: z.number(), deactivated: z.number(), notAuthorized: z.number(), joinedLate: z.number(), placementMissing: z.number(), followUpsOpen: z.number() }),
  validatedProgress: z.object({ count: z.number(), rate: z.number() }),
  /** `passed` and `completed` count samples finished within the 7 to 14 day window; `late` ones are listed apart. */
  retention: z.object({ passed: z.number(), completed: z.number(), due: z.number(), late: z.number() }),
  rows: z.array(z.object({
    studentId: z.string(), name: z.string(), sessions: z.number(), activeMinutes: z.number(), attempts: z.number(),
    newMastery: z.number(), retained: z.number(), missing: z.string().nullable(),
    eligible: z.boolean(), rosterChange: z.string().nullable(), absence: z.string().nullable(), qualifyingWeeks: z.number(), placementDone: z.boolean(),
  })),
});

/* ---------- admin ---------- */
export const adminOverviewSchema = z.object({
  days: z.number(), schoolName: z.string(), eligible: z.number(), activeStudents: z.number(), activeMinutes: z.number(),
  skillsValidated: z.number(), checksSubmitted: z.number(), checksPassed: z.number(),
  classes: z.array(z.object({ id: z.string(), name: z.string(), teacher: z.string(), students: z.number(), active: z.number(), validated: z.number(), minutes: z.number() })),
  trend: z.array(z.object({ date: z.string(), activeStudents: z.number(), validated: z.number() })),
});
/** CSV header: external_id,name,grade,status  (status: active | inactive) */
export const rosterPreviewBody = z.object({ classId: id, csv: z.string().max(200_000) });
export const rosterPreviewSchema = z.object({
  importId: z.string(), classId: z.string(),
  rows: z.array(z.object({
    line: z.number(), externalId: z.string(), name: z.string(), grade: z.string(),
    action: z.enum(["create", "update", "unchanged", "deactivate", "error"]), message: z.string().nullable(),
  })),
  summary: z.object({ create: z.number(), update: z.number(), unchanged: z.number(), deactivate: z.number(), error: z.number() }),
});
export const rosterCommitBody = z.object({ importId: id });
export const rosterCommitSchema = z.object({ created: z.number(), updated: z.number(), deactivated: z.number(), replayed: z.boolean() });
export const dataRequestSchema = z.object({
  id: z.string(), type: z.enum(DATA_REQUEST_TYPES), status: z.enum(DATA_REQUEST_STATUSES), studentId: z.string(), studentName: z.string(),
  requestedBy: z.string(), createdAt: iso, completedAt: iso.nullable(), receipt: z.string().nullable(),
});
export const dataRequestBody = z.object({ type: z.enum(DATA_REQUEST_TYPES), studentId: id, requestedBy: z.string().min(2).max(120) });
export const auditEventSchema = z.object({ id: z.string(), at: iso, actor: z.string(), action: z.string(), target: z.string() });

/* ---------- school setup (admin) ---------- */
/** Stored as written: the same text is pinned on each attempt and shown to teachers. */
export const ACCOMMODATIONS = ["Extended breaks", "Read aloud by an adult", "Large text", "Calculator", "Reduced distractions"] as const;
export const STAFF_ROLES = ["teacher", "school_admin", "safety", "curriculum"] as const;
export const AUTHORIZATION_KINDS = ["school_agreement", "guardian_consent", "staff_access", "support_access"] as const;
export const VERIFY_METHODS = ["in_person", "known_contact", "signed_form"] as const;
const day = z.iso.date("Use a date like 2026-09-01.");
const personName = z.string().trim().min(2, "Enter a full name.").max(80);
const workEmail = z.string().trim().toLowerCase().max(254, "Enter a valid email address.").pipe(z.email("Enter a valid email address."));

export const setupSchema = z.object({
  complete: z.boolean(),
  items: z.array(z.object({
    id: z.enum(["agreement", "class", "teacher", "roster", "safety_contact", "pins"]),
    label: z.string(), detail: z.string(), href: z.string(), done: z.boolean(),
  })),
});
export const adminPersonSchema = userSchema.extend({
  externalId: z.string().nullable(), accommodations: z.array(z.string()),
  /** ready: has a password or PIN. invited: an unused link is still valid. */
  signIn: z.enum(["ready", "invited", "not_set_up"]),
  /** Set when the school admin may not make sign-in links for this account or change its role. */
  managedBy: z.enum(["safety_team", "operator"]).nullable().optional(),
});
export const adminClassSchema = z.object({
  id: z.string(), name: z.string(), grade: z.number(), period: z.string(), joinCode: z.string().nullable(), archivedAt: iso.nullable(),
  students: z.number(), studentsWithPin: z.number(), teachers: z.array(z.object({ id: z.string(), name: z.string(), active: z.boolean() })),
});
export const classBody = z.object({
  name: z.string().trim().min(2, "Enter a class name.").max(80), grade: z.number().int().min(3).max(8),
  period: z.string().trim().max(40), teacherIds: z.array(id).max(20),
});
export const staffBody = z.object({ name: personName, email: workEmail, role: z.enum(STAFF_ROLES) });
export const roleBody = z.object({ role: z.enum(STAFF_ROLES) });
/** `emailed` is true only when the message was really handed to the email service. */
export const accessLinkSchema = z.object({
  purpose: z.enum(["invite", "reset"]), name: z.string(), email: z.string(), url: z.string(), expiresAt: iso,
  emailConfigured: z.boolean(), emailed: z.boolean(),
});
export const transferBody = z.object({ classId: id });
export const accommodationsBody = z.object({ accommodations: z.array(z.string().trim().min(1).max(60)).max(10) });
export const signInCardsSchema = z.object({
  schoolName: z.string(), className: z.string(), joinCode: z.string().nullable(),
  cards: z.array(z.object({ studentId: z.string(), name: z.string(), externalId: z.string().nullable(), pin: z.string() })),
});
export const safetyContactSchema = z.object({ id: z.string(), name: z.string(), email: z.string(), priority: z.number(), active: z.boolean() });
export const safetyContactBody = z.object({ name: personName, email: workEmail, active: z.boolean().optional() });
export const safetyContactOrderBody = z.object({ ids: z.array(id).min(1).max(50) });
export const authorizationSchema = z.object({
  id: z.string(), kind: z.enum(AUTHORIZATION_KINDS), subjectName: z.string().nullable(), grantedByName: z.string(), documentRef: z.string().nullable(),
  grantedAt: iso, expiresAt: iso.nullable(), revokedAt: iso.nullable(), status: z.enum(["active", "upcoming", "expired", "revoked"]),
});
export const authorizationBody = z.object({
  kind: z.enum(AUTHORIZATION_KINDS), subjectUserId: id.nullable().optional(), grantedByName: personName,
  documentRef: z.string().trim().min(2, "Enter where the signed document is kept.").max(200), grantedAt: day, expiresAt: day.nullable().optional(),
});
export const schoolSettingsSchema = z.object({
  id: z.string(), name: z.string(), timeZone: z.string(), emailConfigured: z.boolean(),
  safetyContacts: z.array(safetyContactSchema), authorizations: z.array(authorizationSchema),
});
export const schoolBody = z.object({ name: z.string().trim().min(2, "Enter the school name.").max(120), timeZone: z.string().max(60) });
export const verifyRequestBody = z.object({ method: z.enum(VERIFY_METHODS) });
export const rejectRequestBody = z.object({ reason: z.string().trim().min(3, "Enter a reason.").max(500) });
export const auditPageSchema = z.object({
  events: z.array(auditEventSchema), total: z.number(), page: z.number(), pages: z.number(),
  /** Filter choices present in this school's log. */
  actions: z.array(z.string()), people: z.array(z.object({ id: z.string(), name: z.string() })),
});

export type Setup = z.infer<typeof setupSchema>;
export type AdminPerson = z.infer<typeof adminPersonSchema>;
export type AdminClass = z.infer<typeof adminClassSchema>;
export type ClassBody = z.infer<typeof classBody>;
export type StaffBody = z.infer<typeof staffBody>;
export type StaffRole = (typeof STAFF_ROLES)[number];
export type AccessLink = z.infer<typeof accessLinkSchema>;
export type SignInCards = z.infer<typeof signInCardsSchema>;
export type SafetyContactDto = z.infer<typeof safetyContactSchema>;
export type SafetyContactBody = z.infer<typeof safetyContactBody>;
export type AuthorizationDto = z.infer<typeof authorizationSchema>;
export type AuthorizationKind = (typeof AUTHORIZATION_KINDS)[number];
export type AuthorizationBody = z.infer<typeof authorizationBody>;
export type SchoolSettings = z.infer<typeof schoolSettingsSchema>;
export type SchoolBody = z.infer<typeof schoolBody>;
export type VerifyMethod = (typeof VERIFY_METHODS)[number];
export type AuditPage = z.infer<typeof auditPageSchema>;

/* ---------- curriculum & safety ---------- */
export const curriculumSchema = z.object({
  releaseId: z.string(), title: z.string(), publishedAt: iso, framework: z.string(),
  skills: z.array(skillRefSchema.extend({ objective: z.string(), prerequisites: z.array(z.string()), poolCounts: z.record(z.string(), z.number()) })),
  validation: z.array(z.object({ check: z.string(), passed: z.boolean(), detail: z.string() })),
  /** Whether the signed-in person may publish and retire, for every school. */
  publishing: z.object({ allowed: z.boolean(), message: z.string(), accountId: z.string() }).optional(),
});
/** Curriculum staff only: includes answer keys. */
export const curriculumSkillSchema = z.object({
  skill: skillRefSchema.extend({ objective: z.string(), prerequisites: z.array(z.string()) }),
  lesson: sessionSchema.shape.lesson.unwrap(),
  items: z.array(z.object({ id: z.string(), pool: z.string(), form: z.string().optional(), family: z.string(), band: z.number(), prompt: z.string(), answer: z.string(), hints: z.array(z.string()), choices: studentItemSchema.shape.choices })),
  /** Withdrawn from this release. New work no longer uses them. */
  retired: z.array(z.object({ id: z.string(), prompt: z.string(), pool: z.string(), reason: z.string(), at: iso })).optional(),
});
export const safetyCaseSchema = z.object({
  id: z.string(), category: z.enum(SAFETY_CATEGORIES), studentId: z.string(), studentName: z.string(), excerpt: z.string(),
  /** Every message on the case, oldest first. `excerpt` is the first one. */
  entries: z.array(z.object({ at: iso, category: z.enum(SAFETY_CATEGORIES), text: z.string() })),
  openedAt: iso, deliveredAt: iso.nullable(), acknowledgedAt: iso.nullable(), acknowledgedBy: z.string().nullable(), disposition: z.string().nullable(),
  /** Who was alerted, oldest first. `in_app` only means the case is listed in the queue; nobody was contacted. */
  alerts: z.array(z.object({
    id: z.string(), channel: z.enum(["email", "in_app"]), recipient: z.string().nullable(), status: z.enum(["queued", "sent", "failed", "abandoned"]),
    attempts: z.number(), createdAt: iso, sentAt: iso.nullable(), nextAttemptAt: iso.nullable(), lastError: z.string().nullable(),
  })),
});
/** The accounts that can read cases. Safety staff only. */
export const safetyTeamSchema = z.object({
  members: z.array(z.object({ id: z.string(), name: z.string(), email: z.string(), active: z.boolean(), hasPassword: z.boolean() })),
  /** Staff who could be given the safety role. */
  candidates: z.array(z.object({ id: z.string(), name: z.string(), role: z.enum(ROLES) })),
});
export const safetyColleagueBody = z.object({ name: personName, email: workEmail });
export const safetyCaseFilter = z.enum(["open", "acknowledged", "all"]);
/** Whether alerts can reach anyone. The worker sends them, so a silent worker matters as much as missing settings. */
export const safetyStatusSchema = z.object({
  emailConfigured: z.boolean(), activeContacts: z.number(), escalationMinutes: z.number(), workerRunning: z.boolean(), workerLastRunAt: iso.nullable(),
});
export const safetyAckBody = z.object({ disposition: z.string().min(3).max(500) });

/* ---------- public ---------- */
export const practiceIndexSchema = z.array(z.object({ slug: z.string(), title: z.string(), standard: z.string(), grade: z.number(), questionCount: z.number() }));
export const practiceSetSchema = z.object({ slug: z.string(), title: z.string(), standard: z.string(), grade: z.number(), objective: z.string(), items: z.array(studentItemSchema) });
export const practiceCheckBody = z.object({ itemId: id, answer: z.string().max(40) });
export const practiceCheckSchema = z.object({ correct: z.boolean(), explanation: z.string() });
export const inquiryBody = z.object({
  name: z.string().min(2).max(120), workEmail: z.email().max(254), role: z.enum(["principal", "intervention_director", "math_lead", "teacher", "district_it", "other"]),
  school: z.string().min(2).max(200), state: z.string().min(2).max(60), grades: z.string().min(1).max(60), students: z.coerce.number().int().positive().max(100000), needs: z.string().max(1000).optional(),
});
/** `forwarding` is false when no inbox is set up: the inquiry is stored but nobody is emailed. */
export const inquiryResultSchema = z.object({ reference: z.string(), forwarding: z.boolean().optional() });

/* ---------- sign-in and own account ---------- */
export const staffSignInBody = z.object({ email: z.string().min(1).max(254), password: z.string().min(1).max(200) });
export const studentSignInBody = z.object({ classCode: z.string().min(1).max(40), studentId: z.string().min(1).max(40), pin: z.string().min(1).max(20) });
export const linkBody = z.object({ token: z.string().min(1).max(200), purpose: z.enum(["invite", "reset"]) });
export const linkAcceptBody = linkBody.extend({ password: z.string().max(1000) });
export const linkPreviewSchema = z.object({ name: z.string(), email: z.string(), schoolName: z.string() });
export const forgotPasswordBody = z.object({ email: z.string().min(1).max(254) });
/** `emailed` is false when this deployment cannot send email. It never says whether the account exists. */
export const forgotPasswordSchema = z.object({ emailed: z.boolean() });
export const changePasswordBody = z.object({ current: z.string().min(1).max(200), next: z.string().max(1000) });
export const accountSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("student"), name: z.string(), classes: z.array(z.string()) }),
  z.object({ kind: z.literal("staff"), name: z.string(), email: z.string().nullable(), role: z.enum(ROLES), schoolName: z.string(), hasPassword: z.boolean() }),
]);
export type LinkPreview = z.infer<typeof linkPreviewSchema>;
export type LinkPurpose = z.infer<typeof linkBody>["purpose"];
export type Account = z.infer<typeof accountSchema>;

export type User = z.infer<typeof userSchema>;
export type Me = z.infer<typeof meSchema>;
export type SkillRef = z.infer<typeof skillRefSchema>;
export type Today = z.infer<typeof todaySchema>;
export type SkillProgress = z.infer<typeof skillProgressSchema>;
export type Progress = z.infer<typeof progressSchema>;
export type StudentItem = z.infer<typeof studentItemSchema>;
export type TutorMessage = z.infer<typeof tutorMessageSchema>;
export type Session = z.infer<typeof sessionSchema>;
export type RespondBody = z.infer<typeof respondBody>;
export type RespondResult = z.infer<typeof respondResultSchema>;
export type TutorBody = z.infer<typeof tutorBody>;
export type ClassSummary = z.infer<typeof classSummarySchema>;
export type Flag = z.infer<typeof flagSchema>;
export type RosterRow = z.infer<typeof rosterRowSchema>;
export type ClassDetail = z.infer<typeof classDetailSchema>;
export type LearnerDetail = z.infer<typeof learnerDetailSchema>;
export type AssignBody = z.infer<typeof assignBody>;
export type AssignResult = z.infer<typeof assignResultSchema>;
export type Group = z.infer<typeof groupSchema>;
export type AssignmentRow = z.infer<typeof assignmentSchema>;
export type AssignmentChange = z.infer<typeof assignmentChangeBody>;
export type Report = z.infer<typeof reportSchema>;
export type AdminOverview = z.infer<typeof adminOverviewSchema>;
export type RosterPreview = z.infer<typeof rosterPreviewSchema>;
export type RosterCommit = z.infer<typeof rosterCommitSchema>;
export type DataRequest = z.infer<typeof dataRequestSchema>;
export type DataRequestBody = z.infer<typeof dataRequestBody>;
export type AuditEvent = z.infer<typeof auditEventSchema>;
export type Curriculum = z.infer<typeof curriculumSchema>;
export type CurriculumSkill = z.infer<typeof curriculumSkillSchema>;
export type SafetyCase = z.infer<typeof safetyCaseSchema>;
export type SafetyTeam = z.infer<typeof safetyTeamSchema>;
export type SafetyCaseFilter = z.infer<typeof safetyCaseFilter>;
export type SafetyStatus = z.infer<typeof safetyStatusSchema>;
export type PracticeIndex = z.infer<typeof practiceIndexSchema>;
export type PracticeSet = z.infer<typeof practiceSetSchema>;
export type PracticeCheck = z.infer<typeof practiceCheckSchema>;
export type InquiryBody = z.infer<typeof inquiryBody>;
