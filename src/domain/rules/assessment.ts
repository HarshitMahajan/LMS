/** Independent check and delayed retention rules. */
import { POLICY } from "../enums";

const DAY = 86_400_000;

export interface CheckDecision {
  outcome: "validated" | "continue_practice" | "needs_support";
  /** A corrective followed by a different form is required. */
  corrective: boolean;
  /** Raise the repeated-failure flag so a teacher reviews the student. */
  staffReview: boolean;
}

/** `priorFailures` counts earlier unsuccessful checks for the same skill. */
export function scoreCheck(score: number, priorFailures: number): CheckDecision {
  if (score >= POLICY.checkPass) return { outcome: "validated", corrective: false, staffReview: false };
  return {
    outcome: score === POLICY.checkPass - 1 ? "continue_practice" : "needs_support",
    corrective: true,
    staffReview: priorFailures + 1 >= POLICY.failedChecksBeforeFlag,
  };
}

export const scoreRetention = (score: number): "retained" | "review_due" => (score >= POLICY.retentionPass ? "retained" : "review_due");

/** The delayed sample opens 7 days after validation and should be finished by day 14. */
export function retentionWindow(validatedAt: Date) {
  return {
    dueAt: new Date(validatedAt.getTime() + POLICY.retentionMinDays * DAY),
    closesAt: new Date(validatedAt.getTime() + POLICY.retentionMaxDays * DAY),
  };
}

/**
 * Picks a parallel form whose families the learner has never seen. `offset` rotates the starting point
 * so different students start on different forms. Null means the bank is exhausted.
 */
export function pickForm<F extends string>(forms: { form: F; families: string[] }[], seen: ReadonlySet<string>, offset: number): F | null {
  for (let i = 0; i < forms.length; i++) {
    const candidate = forms[(i + offset) % forms.length];
    if (candidate.families.every((family) => !seen.has(family))) return candidate.form;
  }
  return null;
}
