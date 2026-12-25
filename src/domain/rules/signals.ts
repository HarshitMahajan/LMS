/** Classroom signals: repeated errors, inactivity and disconnection. */
import { POLICY, type Presence } from "../enums";

/** A heartbeat older than this means the browser is gone. */
export const OFFLINE_SECONDS = 75;
/** After this long without any signal the student has not started in the current block. */
export const AWAY_SECONDS = 45 * 60;

export interface StreakState { count: number; requestIds: string[] }

/**
 * Counts consecutive eligible practice errors. A request id is counted once, so network retries
 * cannot raise a flag. `flag` is true when a new error leaves the streak at or past the threshold.
 */
export function recordPracticeAnswer(state: StreakState, requestId: string, correct: boolean): StreakState & { flag: boolean } {
  if (state.requestIds.includes(requestId)) return { ...state, flag: false };
  const requestIds = [...state.requestIds, requestId].slice(-20);
  const count = correct ? 0 : state.count + 1;
  return { count, requestIds, flag: !correct && count >= POLICY.struggleStreak };
}

export function presenceOf(input: { lessonOpen: boolean; lastSeenAt: number | null; lastActivityAt: number | null }, now: number): Presence {
  const { lessonOpen, lastSeenAt, lastActivityAt } = input;
  if (!lessonOpen || lastSeenAt === null) return "not_started";
  const unseen = (now - lastSeenAt) / 1000;
  if (unseen >= AWAY_SECONDS) return "not_started";
  if (unseen > OFFLINE_SECONDS) return "offline";
  return (now - (lastActivityAt ?? lastSeenAt)) / 1000 >= POLICY.idleSeconds ? "idle" : "working";
}
