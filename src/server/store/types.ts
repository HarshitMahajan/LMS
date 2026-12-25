/** Records held by the repository. A Postgres implementation stores the same shapes. */
import type { BandEstimate, Observation } from "@/domain/rules/placement";
import type { RosterPreview, Session } from "@/domain/contracts";
import type { ReviewStatus, SkillContent } from "@/domain/authoring";
import type { Item, Skill } from "@/domain/curriculum";
import type { ValidationResult } from "@/domain/rules/publish";
import type {
  AssignmentType, DataRequestStatus, DataRequestType, FlagStatus, FlagType, Role, SafetyCategory, SessionPhase, SkillStatus,
} from "@/domain/enums";

export interface School { id: string; name: string; timeZone: string }
export interface ClassRoom { id: string; schoolId: string; name: string; grade: number; period: string; teacherIds: string[]; version: number;
  /** Short code students type at sign-in. Unique across schools. */
  joinCode: string | null; archivedAt: string | null }
export interface UserRecord {
  id: string; schoolId: string; name: string; role: Role; email: string | null; grade: number | null;
  externalId: string | null; active: boolean; accommodations: string[];
}
export interface Enrollment { id: string; classId: string; studentId: string; startedAt: string; endedAt: string | null }
export interface Assignment {
  id: string; classId: string; studentId: string; type: AssignmentType; skillId: string | null; dueDate: string | null;
  overrideReason: string | null; createdBy: string; createdAt: string; status: "open" | "done" | "superseded";
}

export type SessionResult = NonNullable<Session["result"]>;
export interface SavedRequest { itemId: string; answer: string; feedback: { correct: boolean; message: string } | null }

export interface SessionRecord {
  id: string; studentId: string; classId: string; assignmentId: string | null;
  kind: "placement" | "skill" | "retention";
  phase: SessionPhase;
  skillId: string | null; goalSkillId: string | null;
  routeReason: string | null; queuedPrerequisite: boolean;
  /** Pinned items: the guided sequence during practice, the chosen form during check and retention. */
  itemIds: string[];
  form: string | null;
  /** Practice items completed, and tries on the current one. */
  index: number; tries: number; practiceTotal: number;
  answers: Record<string, string>;
  unsure: string[];
  observations: Observation[];
  total: number;
  revision: number;
  requests: Record<string, SavedRequest>;
  hintsServed: Record<string, number>;
  result: SessionResult | null;
  /** Closed sessions are read-only receipts. */
  closed: boolean;
  nextSessionId: string | null;
  releaseId: string; policyVersion: string; accommodations: string[];
  createdAt: string; updatedAt: string;
}

export interface ResponseRecord {
  id: string; sessionId: string; studentId: string; classId: string; skillId: string; itemId: string; family: string;
  phase: SessionPhase; answer: string; correct: boolean; unsure: boolean; misconception: string | null; at: string;
}
export interface SkillState {
  id: string; studentId: string; skillId: string; status: SkillStatus;
  validatedAt: string | null; retentionDueAt: string | null; retentionClosesAt: string | null; retainedAt: string | null;
  lastScore: string | null; failedChecks: number;
}
export interface PlacementSnapshot { id: string; studentId: string; at: string; observations: Observation[]; estimates: BandEstimate[] }
export interface LearningEvent { id: string; studentId: string; classId: string; at: string; type: string; label: string; detail: string }
export interface MessageRecord {
  id: string; sessionId: string; studentId: string; itemId: string | null; role: "student" | "tutor"; text: string; at: string;
  source: "authored" | "model" | "safety" | null;
  /** Safety-related: visible to the student and safety staff only. */
  restricted: boolean;
  requestId: string | null;
}
export interface FlagRecord {
  id: string; studentId: string; classId: string; assignmentId: string | null; type: FlagType; status: FlagStatus;
  title: string; reason: string; openedAt: string; lastSignalAt: string; skillId: string | null; note: string | null; resolvedAt: string | null;
}
export interface Streak { id: string; count: number; requestIds: string[] }
export interface PresenceRecord {
  id: string; lastSeenAt: string; lastActivityAt: string;
  /** The client sends passive liveness pings, so silence can be read as a lost connection. */
  pings: boolean;
  /** Demo only: seeded students keep this state until they really use the app. */
  simulated: "working" | "idle" | "offline" | null;
}
export interface ActivityInterval { id: string; studentId: string; classId: string; startAt: string; endAt: string }
export interface SafetyRecord {
  id: string; schoolId: string; category: SafetyCategory; studentId: string; excerpt: string; openedAt: string;
  deliveredAt: string | null; acknowledgedAt: string | null; acknowledgedBy: string | null; disposition: string | null;
}
export interface DataRequestRecord {
  id: string; schoolId: string; type: DataRequestType; status: DataRequestStatus; studentId: string; requestedBy: string;
  createdAt: string; completedAt: string | null; receipt: string | null;
}
export interface AuditRecord { id: string; schoolId: string; at: string; actorId: string | null; action: string; targetUserId: string | null; target: string }
export interface Idempotency { id: string; hash: string; assignmentId: string; assigned: number }
export interface RosterImport {
  id: string; schoolId: string; classId: string; createdBy: string; createdAt: string; csv: string; preview: RosterPreview;
  committed: { created: number; updated: number; deactivated: number } | null;
}
export interface Inquiry { id: string; at: string; body: Record<string, unknown>; handedOffAt: string | null }
/** `id` is the SHA-256 hex of the cookie token; the token itself is never stored. */
export interface AuthSession { id: string; userId: string; method: "demo" | "password" | "student_pin" | "google"; createdAt: string; expiresAt: string }
/** `id` is the user id. `secretHash` is a salted scrypt hash of a staff password or a student PIN. */
export interface Credential { id: string; secretHash: string; mustChange: boolean; failedAttempts: number; lockedUntil: string | null; updatedAt: string }
/** Single-use invite or reset link. `id` is the SHA-256 hex of the token in the link. */
export interface AccountToken { id: string; userId: string; purpose: "invite" | "reset"; createdBy: string | null; createdAt: string; expiresAt: string; usedAt: string | null }
/** Adults a school approved to receive safety alerts, in the order they are tried. */
export interface SafetyContact { id: string; schoolId: string; name: string; email: string; priority: number; active: boolean; createdAt: string }
export interface Delivery {
  id: string; schoolId: string; safetyCaseId: string | null; contactId: string | null; channel: "email" | "in_app";
  template: string; status: "queued" | "sent" | "failed" | "abandoned"; dedupeKey: string; attemptCount: number;
  nextAttemptAt: string | null; sentAt: string | null; lastError: string | null; createdAt: string;
}
/** Written in the same transaction as the change it describes. Payloads hold ids and operational metadata only. */
export interface OutboxRecord {
  id: string; schoolId: string; type: string; actorId: string | null; subjectId: string | null; sessionId: string | null;
  payload: Record<string, string | number | boolean | null>; occurredAt: string; availableAt: string; publishedAt: string | null; attemptCount: number;
}
/** What the school authorized, by whom, and the document that says so. */
export interface Authorization {
  id: string; schoolId: string; kind: "school_agreement" | "guardian_consent" | "staff_access" | "support_access"; subjectUserId: string | null;
  grantedByName: string; documentRef: string | null; grantedAt: string; expiresAt: string | null; revokedAt: string | null;
}

/** Last completed tick of the background worker (`id` "main"). Not school data. */
export interface WorkerState { id: string; lastTickAt: string }

/* Curriculum. Releases are shared by every school; drafts belong to the school that writes them. */
export interface ReleaseRecord {
  id: string; title: string; framework: string; status: "draft" | "published" | "retired";
  publishedAt: string | null; publishedBy: string | null;
  /** The release this one was edited from. Null for releases that ship with the app. */
  baseReleaseId: string | null;
  /** What changed, in the publisher's words. */
  note: string; validation: ValidationResult[];
  /** Faulty items withdrawn after the publish. They stay readable in history. Only ever grows. */
  retirements: { itemId: string; reason: string; at: string; by: string }[];
}
/** The content of a release. `id` is the release id. Written once, while the release is still a draft. */
export interface ReleaseContent { id: string; framework: string; skills: Skill[]; items: Item[]; misconceptionLabels: Record<string, string> }
/** The one row (`id` "current") that says which release is served. The revision also counts retirements. */
export interface CurriculumHead { id: string; releaseId: string; revision: number }
/** One set of proposed changes. A school has at most one open draft. */
export interface CurriculumDraft {
  id: string; schoolId: string; title: string; note: string; baseReleaseId: string; status: "open" | "published" | "discarded";
  /** Counts every change to the draft or to one of its skills. */
  revision: number; createdBy: string | null; createdAt: string; updatedAt: string; publishedReleaseId: string | null;
}
/** A skill that differs from the base release. `id` is `draftId:skillId`. */
export interface DraftSkill {
  id: string; draftId: string; schoolId: string; skillId: string; revision: number; content: SkillContent; status: ReviewStatus;
  /** Everyone who changed it since it was last approved. None of them may approve it. */
  authors: string[]; submittedBy: string | null; submittedAt: string | null;
  reviewedBy: string | null; reviewedAt: string | null; comment: string | null; updatedBy: string | null; updatedAt: string;
}

export interface Tables {
  schools: School; classes: ClassRoom; users: UserRecord; enrollments: Enrollment; assignments: Assignment; sessions: SessionRecord;
  responses: ResponseRecord; skillStates: SkillState; placements: PlacementSnapshot; events: LearningEvent; messages: MessageRecord;
  flags: FlagRecord; streaks: Streak; presence: PresenceRecord; activity: ActivityInterval; safetyCases: SafetyRecord;
  dataRequests: DataRequestRecord; audit: AuditRecord; idempotency: Idempotency; imports: RosterImport; inquiries: Inquiry;
  authSessions: AuthSession; credentials: Credential; accountTokens: AccountToken; safetyContacts: SafetyContact; deliveries: Delivery;
  outbox: OutboxRecord; authorizations: Authorization; workerState: WorkerState;
  releases: ReleaseRecord; releaseContents: ReleaseContent; curriculumHead: CurriculumHead; curriculumDrafts: CurriculumDraft; draftSkills: DraftSkill;
}
