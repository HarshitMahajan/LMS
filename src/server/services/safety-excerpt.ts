/**
 * What a student wrote, as kept on a safety case. One message is stored as it is. When later messages join the open case
 * every one gets a line of its own with its time and category, so nothing is replaced.
 */
import { SAFETY_CATEGORIES, type SafetyCategory } from "@/domain/enums";
import type { SafetyRecord } from "../store/types";

export interface ExcerptEntry { at: string; category: SafetyCategory; text: string }

/** Enough for about a hundred messages. The next one after that opens a new case, so no message is ever left out. */
export const CASE_CHARS = 20_000;

/** Starts the excerpt of a check-in, so safety staff can tell it from a case at a glance. */
export const CHECK_IN = "Check-in request, no danger stated: ";
export const isCheckIn = (record: Pick<SafetyRecord, "excerpt">) => record.excerpt.startsWith(CHECK_IN);

const LINE = new RegExp(`^\\[(\\d{4}-\\d\\d-\\d\\dT[\\d:.]+Z)\\] \\[(${SAFETY_CATEGORIES.join("|")})\\] (.*)$`);

/** Line breaks would let a message look like several. */
export const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

export function entriesOf(record: Pick<SafetyRecord, "excerpt" | "openedAt" | "category">): ExcerptEntry[] {
  const lines = record.excerpt.split("\n").map((line) => LINE.exec(line));
  // A single line is always the message itself, whatever it looks like.
  if (lines.length < 2 || lines.some((line) => !line)) return [{ at: record.openedAt, category: record.category, text: record.excerpt }];
  return lines.map((line) => ({ at: line![1], category: line![2] as SafetyCategory, text: line![3] }));
}

/** The excerpt with one more message, or null when the case is full. */
export function withEntry(record: Pick<SafetyRecord, "excerpt" | "openedAt" | "category">, entry: ExcerptEntry): string | null {
  const next = [...entriesOf(record), entry].map(({ at, category, text }) => `[${at}] [${category}] ${oneLine(text)}`).join("\n");
  return next.length > CASE_CHARS ? null : next;
}

const RANK: Record<SafetyCategory, number> = { other: 0, violence: 1, abuse: 2, self_harm: 3 };
export const isSerious = (category: SafetyCategory) => RANK[category] > 0;
export const higher = (a: SafetyCategory, b: SafetyCategory) => (RANK[b] > RANK[a] ? b : a);
