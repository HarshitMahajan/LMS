/** Typed client for the contract in src/domain/contracts.ts. UI code talks to the backend only through this file. */
import type * as A from "@/domain/authoring";
import type * as C from "@/domain/contracts";

export const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API_BASE}/api${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "include",
    cache: "no-store",
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new ApiError(res.status, data?.error ?? `Request failed (${res.status})`);
  }
  return (await res.json()) as T;
}

const enc = encodeURIComponent;

export const api = {
  me: () => request<C.Me>("/me"),
  demoUsers: () => request<C.User[]>("/demo/users"),
  demoLogin: (userId: string) => request<C.Me>("/auth/demo-login", { userId }),
  logout: () => request<{ ok: true }>("/auth/logout", {}),
  signInStaff: (email: string, password: string) => request<C.Me>("/auth/login", { email, password }),
  signInStudent: (classCode: string, studentId: string, pin: string) => request<C.Me>("/auth/student-login", { classCode, studentId, pin }),
  previewLink: (token: string, purpose: C.LinkPurpose) => request<C.LinkPreview>("/auth/link", { token, purpose }),
  acceptLink: (token: string, purpose: C.LinkPurpose, password: string) => request<C.Me>("/auth/link/accept", { token, purpose, password }),
  forgotPassword: (email: string) => request<{ emailed: boolean }>("/auth/forgot-password", { email }),
  account: () => request<C.Account>("/auth/account"),
  changePassword: (current: string, next: string) => request<{ ok: true }>("/auth/change-password", { current, next }),
  logoutEverywhere: () => request<{ ok: true }>("/auth/logout-everywhere", {}),
  resetDemo: () => request<{ ok: true }>("/demo/reset", {}),

  today: () => request<C.Today>("/students/me/today"),
  progress: () => request<C.Progress>("/students/me/progress"),
  session: (id: string) => request<C.Session>(`/sessions/${enc(id)}`),
  advance: (id: string) => request<C.Session>(`/sessions/${enc(id)}/advance`, {}),
  respond: (id: string, body: C.RespondBody) => request<C.RespondResult>(`/sessions/${enc(id)}/responses`, body),
  submit: (id: string) => request<C.Session>(`/sessions/${enc(id)}/submit`, {}),
  tutor: (id: string, body: C.TutorBody) => request<C.Session>(`/sessions/${enc(id)}/tutor`, body),
  /** Call on real interaction. `passive` marks an open-but-untouched page, which enables offline detection. */
  heartbeat: (id: string, passive?: boolean) => request<{ ok: true }>(`/sessions/${enc(id)}/heartbeat`, passive ? { passive } : {}),

  classes: () => request<C.ClassSummary[]>("/classes"),
  classDetail: (id: string) => request<C.ClassDetail>(`/classes/${enc(id)}`),
  learner: (classId: string, studentId: string) => request<C.LearnerDetail>(`/classes/${enc(classId)}/students/${enc(studentId)}`),
  assign: (classId: string, body: C.AssignBody) => request<C.AssignResult>(`/classes/${enc(classId)}/assignments`, body),
  learnerSummary: (classId: string, studentId: string) => request<C.LearnerDetail>(`/classes/${enc(classId)}/students/${enc(studentId)}?view=summary`),
  assignments: (classId: string) => request<C.AssignmentRow[]>(`/classes/${enc(classId)}/assignments`),
  changeAssignments: (classId: string, body: C.AssignmentChange) => request<{ changed: number }>(`/classes/${enc(classId)}/assignments/change`, body),
  /** `preset` is resolved in the school's time zone; the answer carries the exact dates. */
  reportPreset: (classId: string, preset: string) => request<C.Report>(`/classes/${enc(classId)}/report?preset=${enc(preset)}`),
  reportSummaryCsvUrl: (classId: string, from: string, to: string) => `${API_BASE}/api/classes/${enc(classId)}/report.csv?part=summary&from=${enc(from)}&to=${enc(to)}`,
  acknowledgeFlag: (id: string, note?: string) => request<C.Flag>(`/flags/${enc(id)}/acknowledge`, { note }),
  resolveFlag: (id: string, note?: string) => request<C.Flag>(`/flags/${enc(id)}/resolve`, { note }),
  groups: (classId: string) => request<C.Group[]>(`/classes/${enc(classId)}/groups`),
  report: (classId: string, from: string, to: string) => request<C.Report>(`/classes/${enc(classId)}/report?from=${enc(from)}&to=${enc(to)}`),
  reportCsvUrl: (classId: string, from: string, to: string) => `${API_BASE}/api/classes/${enc(classId)}/report.csv?from=${enc(from)}&to=${enc(to)}`,
  classStreamUrl: (classId: string) => `${API_BASE}/api/classes/${enc(classId)}/stream`,

  adminOverview: (days: 7 | 30 | 90) => request<C.AdminOverview>(`/admin/overview?days=${days}`),
  people: () => request<C.User[]>("/admin/people"),
  deactivateUser: (id: string) => request<C.User>(`/admin/users/${enc(id)}/deactivate`, {}),
  rosterPreview: (classId: string, csv: string) => request<C.RosterPreview>("/admin/rosters/preview", { classId, csv }),
  rosterCommit: (importId: string) => request<C.RosterCommit>("/admin/rosters/commit", { importId }),
  dataRequests: () => request<C.DataRequest[]>("/admin/data-requests"),
  createDataRequest: (body: C.DataRequestBody) => request<C.DataRequest>("/admin/data-requests", body),
  completeDataRequest: (id: string) => request<C.DataRequest>(`/admin/data-requests/${enc(id)}/complete`, {}),
  audit: () => request<C.AuditEvent[]>("/admin/audit"),

  /* school setup */
  setup: () => request<C.Setup>("/admin/setup"),
  adminPeople: () => request<C.AdminPerson[]>("/admin/people"),
  adminClasses: () => request<C.AdminClass[]>("/admin/classes"),
  createClass: (body: C.ClassBody) => request<C.AdminClass>("/admin/classes", body),
  updateClass: (id: string, body: C.ClassBody) => request<C.AdminClass>(`/admin/classes/${enc(id)}`, body),
  archiveClass: (id: string) => request<C.AdminClass>(`/admin/classes/${enc(id)}/archive`, {}),
  regenerateJoinCode: (id: string) => request<C.AdminClass>(`/admin/classes/${enc(id)}/join-code`, {}),
  /** Replaces every PIN in the class. Teachers of the class may call it too. */
  signInCards: (classId: string) => request<C.SignInCards>(`/admin/classes/${enc(classId)}/pins`, {}),
  addStaff: (body: C.StaffBody) => request<C.AccessLink>("/admin/staff", body),
  sendInvite: (id: string) => request<C.AccessLink>(`/admin/users/${enc(id)}/invite`, {}),
  sendReset: (id: string) => request<C.AccessLink>(`/admin/users/${enc(id)}/reset`, {}),
  changeRole: (id: string, role: C.StaffRole) => request<C.User>(`/admin/users/${enc(id)}/role`, { role }),
  reactivateUser: (id: string) => request<C.User>(`/admin/users/${enc(id)}/reactivate`, {}),
  issuePin: (studentId: string) => request<{ pin: string }>(`/admin/users/${enc(studentId)}/pin`, {}),
  transferStudent: (id: string, classId: string) => request<C.User>(`/admin/users/${enc(id)}/transfer`, { classId }),
  setAccommodations: (id: string, accommodations: string[]) => request<{ accommodations: string[] }>(`/admin/users/${enc(id)}/accommodations`, { accommodations }),
  schoolSettings: () => request<C.SchoolSettings>("/admin/school"),
  updateSchool: (body: C.SchoolBody) => request<C.SchoolSettings>("/admin/school", body),
  addSafetyContact: (body: C.SafetyContactBody) => request<C.SchoolSettings>("/admin/safety-contacts", body),
  updateSafetyContact: (id: string, body: C.SafetyContactBody) => request<C.SchoolSettings>(`/admin/safety-contacts/${enc(id)}`, body),
  orderSafetyContacts: (ids: string[]) => request<C.SchoolSettings>("/admin/safety-contacts/order", { ids }),
  addAuthorization: (body: C.AuthorizationBody) => request<C.SchoolSettings>("/admin/authorizations", body),
  revokeAuthorization: (id: string) => request<C.SchoolSettings>(`/admin/authorizations/${enc(id)}/revoke`, {}),
  verifyDataRequest: (id: string, method: C.VerifyMethod) => request<C.DataRequest>(`/admin/data-requests/${enc(id)}/verify`, { method }),
  rejectDataRequest: (id: string, reason: string) => request<C.DataRequest>(`/admin/data-requests/${enc(id)}/reject`, { reason }),
  /** Each download is recorded in the audit log. */
  dataRequestExportUrl: (id: string) => `${API_BASE}/api/admin/data-requests/${enc(id)}/export`,
  auditPage: (query: string) => request<C.AuditPage>(`/admin/audit/search?${query}`),
  auditCsvUrl: (query: string) => `${API_BASE}/api/admin/audit/export.csv?${query}`,

  curriculum: () => request<C.Curriculum>("/curriculum"),
  curriculumSkill: (id: string) => request<C.CurriculumSkill>(`/curriculum/skills/${enc(id)}`),
  /* Curriculum authoring. `revision` is the one last seen; a newer one on the server is refused with 409. */
  curriculumDraft: () => request<A.DraftOverview>("/curriculum/draft"),
  startDraft: (body: { title: string; note: string }) => request<A.DraftOverview>("/curriculum/draft", body),
  updateDraft: (body: { title: string; note: string; revision: number }) => request<A.DraftOverview>("/curriculum/draft/details", body),
  discardDraft: (revision: number) => request<A.DraftOverview>("/curriculum/draft/discard", { revision }),
  updateDraftBase: (revision: number) => request<A.DraftOverview>("/curriculum/draft/update-base", { revision }),
  importDraft: (revision: number, file: string) => request<A.ImportResult>("/curriculum/draft/import", { revision, file }),
  /** Each download is recorded in the audit log. */
  draftExportUrl: (scope: "all" | "changed") => `${API_BASE}/api/curriculum/draft/export?scope=${scope}`,
  publishDraft: (revision: number) => request<{ releaseId: string }>("/curriculum/draft/publish", { revision }),
  draftSkill: (id: string) => request<A.DraftSkillView>(`/curriculum/draft/skills/${enc(id)}`),
  saveDraftSkill: (id: string, revision: number, content: A.SkillContent) => request<A.DraftSkillView>(`/curriculum/draft/skills/${enc(id)}`, { revision, content }),
  previewDraftSkill: (id: string) => request<A.StudentPreview>(`/curriculum/draft/skills/${enc(id)}/preview`),
  submitDraftSkill: (id: string, revision: number) => request<A.DraftSkillView>(`/curriculum/draft/skills/${enc(id)}/submit`, { revision }),
  undoDraftSkill: (id: string, revision: number) => request<A.DraftSkillView>(`/curriculum/draft/skills/${enc(id)}/undo`, { revision }),
  reviewDraftSkill: (id: string, body: { revision: number; decision: "approve" | "return"; comment: string }) => request<A.DraftSkillView>(`/curriculum/draft/skills/${enc(id)}/review`, body),
  retireItem: (id: string, reason: string) => request<{ effect: string }>(`/curriculum/items/${enc(id)}/retire`, { reason }),
  releaseHistory: () => request<A.ReleaseSummary[]>("/curriculum/releases"),
  compareReleases: (from: string, to: string) => request<A.ReleaseComparison>(`/curriculum/releases/compare?from=${enc(from)}&to=${enc(to)}`),
  safetyCases: (status: C.SafetyCaseFilter = "all") => request<C.SafetyCase[]>(`/safety/cases?status=${status}`),
  safetyStatus: () => request<C.SafetyStatus>("/safety/status"),
  safetyTeam: () => request<C.SafetyTeam>("/safety/team"),
  addSafetyColleague: (body: { name: string; email: string }) => request<C.AccessLink>("/safety/team", body),
  grantSafety: (id: string) => request<C.AccessLink>(`/safety/team/${enc(id)}/grant`, {}),
  safetyColleagueLink: (id: string) => request<C.AccessLink>(`/safety/team/${enc(id)}/link`, {}),
  safetyLog: () => request<C.AuditEvent[]>("/safety/log"),
  acknowledgeSafetyCase: (id: string, disposition: string) => request<C.SafetyCase>(`/safety/cases/${enc(id)}/acknowledge`, { disposition }),

  practiceIndex: () => request<C.PracticeIndex>("/practice"),
  practiceSet: (slug: string) => request<C.PracticeSet>(`/practice/${enc(slug)}`),
  checkPractice: (slug: string, itemId: string, answer: string) => request<C.PracticeCheck>(`/practice/${enc(slug)}/check`, { itemId, answer }),
  inquiry: (body: C.InquiryBody) => request<{ reference: string; forwarding?: boolean }>("/inquiries", body),
};
