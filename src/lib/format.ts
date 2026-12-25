import type { FlagType, Presence, SessionPhase, SkillStatus } from "@/domain/enums";

export const PHASE_LABEL: Record<SessionPhase, string> = {
  placement: "Placement", instruction: "Lesson", practice: "Guided practice", check: "Independent check",
  result: "Result", corrective: "Corrective", retention: "Retention check", complete: "Complete",
};
export const PRESENCE_LABEL: Record<Presence, string> = { working: "Working", idle: "Idle", offline: "Offline", not_started: "Not started" };
export const SKILL_STATUS_LABEL: Record<SkillStatus, string> = {
  not_started: "Not started", in_progress: "In progress", validated: "Validated", retained: "Retained", review_due: "Review due",
};
export const FLAG_LABEL: Record<FlagType, string> = {
  struggle: "Needs help", idle: "Idle", offline: "Offline", repeated_check_failure: "Check not passed twice",
  placement_review: "Review placement", bank_exhausted: "Review needed",
};

const dateFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const dateTimeFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
export const formatDate = (iso: string | null | undefined) => (iso ? dateFmt.format(new Date(iso)) : "—");
export const formatDateTime = (iso: string | null | undefined) => (iso ? dateTimeFmt.format(new Date(iso)) : "—");
export const formatPercent = (ratio: number) => `${Math.round(ratio * 100)}%`;
export function formatRelative(iso: string | null | undefined, now = Date.now()) {
  if (!iso) return "No activity";
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return "Just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return formatDate(iso);
}
export const newRequestId = () => crypto.randomUUID();
