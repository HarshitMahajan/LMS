import type { SkillProgress } from "@/domain/contracts";
import { formatDay } from "./dates";
import { scoreText } from "./speak-math";

export const strandLabel = (strand: string) => strand.charAt(0).toUpperCase() + strand.slice(1);

/** Groups rows by strand, keeping the curriculum's own order for strands and skills. */
export function byStrand<T>(rows: T[], strandOf: (row: T) => string): { strand: string; label: string; rows: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const row of rows) groups.set(strandOf(row), [...(groups.get(strandOf(row)) ?? []), row]);
  return [...groups].map(([strand, list]) => ({ strand, label: strandLabel(strand), rows: list }));
}

/** When the delayed follow-up can be taken, and by when it is meant to be done. */
export function followUpText(row: Pick<SkillProgress, "retentionDueAt" | "retentionClosesAt">, now = Date.now()): string | null {
  if (!row.retentionDueAt) return null;
  const closes = row.retentionClosesAt;
  if (Date.parse(row.retentionDueAt) > now) return `Follow-up opens ${formatDay(row.retentionDueAt)}${closes ? `, best done by ${formatDay(closes)}` : ""}`;
  if (closes && Date.parse(closes) < now) return `Follow-up was due by ${formatDay(closes)}. It can still be done`;
  return `Follow-up is open now${closes ? `, best done by ${formatDay(closes)}` : ""}`;
}

export function skillFacts(row: SkillProgress, now = Date.now()): string[] {
  return [
    row.validatedAt && `Shown on your own ${formatDay(row.validatedAt)}`,
    row.retainedAt && `Remembered ${formatDay(row.retainedAt)}`,
    followUpText(row, now),
    row.lastScore && `Last score ${scoreText(row.lastScore)}`,
  ].filter((fact): fact is string => Boolean(fact));
}
