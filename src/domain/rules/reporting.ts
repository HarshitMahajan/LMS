/** Definitions of the class report measures. The screen, the printed page and the CSV all read this list. */
import type { Report } from "../contracts";

/** A learning session counts toward weekly participation from this many active minutes. */
export const QUALIFYING_MINUTES = 8;
export const QUALIFYING_SESSIONS = 2;

export const REPORT_PRESETS = {
  this_week: "This week", last_week: "Last week", last_4_weeks: "Last 4 full weeks", last_28_days: "Last 28 days", school_year: "School year so far",
} as const;
export type ReportPreset = keyof typeof REPORT_PRESETS;

export interface Metric { key: string; label: string; count: number; of: number; percent: string | null; none: string; definition: string }

/** Whole percent, or null when there is nobody to divide by. */
export const percentOf = (count: number, of: number) => (of > 0 ? `${Math.round((count / of) * 100)}%` : null);

export function reportMetrics(report: Report): Metric[] {
  const { participation, placement, validatedProgress, retention, eligible } = report;
  const metric = (key: string, label: string, count: number, of: number, none: string, definition: string): Metric =>
    ({ key, label, count, of, percent: percentOf(count, of), none, definition });
  return [
    metric("placement_activation", "Placement activation", placement.count, eligible, "No eligible students",
      `Eligible students who finished placement by the end of the day of their second session, out of the eligible roster. ${placement.finished} finished by the end of this range.`),
    metric("weekly_participation", "Weekly participation", participation.count, participation.eligible, "No eligible students",
      `Eligible students with ${QUALIFYING_SESSIONS} or more learning sessions of at least ${QUALIFYING_MINUTES} active minutes in one school week, out of the students eligible that week. The latest complete week in the range is shown. Active minutes are an estimate from activity in the app.`),
    metric("validated_progress", "Validated progress", validatedProgress.count, eligible, "No eligible students",
      "Eligible students with at least one skill validated for the first time on an independent check in this range, out of the eligible roster."),
    metric("retention_passed", "Retention", retention.passed, retention.completed, "No follow-ups completed in their window",
      "Delayed samples passed, out of delayed samples completed 7 to 14 days after validation."),
    metric("follow_up_completion", "Follow-up completion", retention.completed, retention.due, "No follow-ups due",
      `Delayed samples completed in their 7 to 14 day window, out of all that came due. ${retention.late} completed late, ${retention.due - retention.completed - retention.late} still open.`),
  ];
}

/** Reasons a number may be incomplete, each counted on its own. */
export function reportGaps({ gaps }: Report): { key: string; label: string; count: number }[] {
  return [
    { key: "no_activity", label: "Eligible, with no activity in this range", count: gaps.noActivity },
    { key: "placement_missing", label: "Eligible, placement not finished", count: gaps.placementMissing },
    { key: "follow_ups_open", label: "Follow-ups due and not completed", count: gaps.followUpsOpen },
    { key: "joined_during_range", label: "Joined during this range", count: gaps.joinedLate },
    { key: "left_class", label: "Left the class (not counted as eligible)", count: gaps.leftClass },
    { key: "account_deactivated", label: "Account deactivated (not counted as eligible)", count: gaps.deactivated },
    { key: "not_authorized", label: "Authorization ended or withdrawn (not counted as eligible)", count: gaps.notAuthorized },
  ];
}
