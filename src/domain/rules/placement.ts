/** Banded placement. A transparent heuristic: it estimates a starting band per strand and never creates mastery. */
import type { Confidence } from "../enums";
import { evidenceFor, probePositive } from "./routing";

export const PLACEMENT_MIN = 12;
export const PLACEMENT_MAX = 18;

export interface PlacementItem { id: string; family: string; strand: string; band: number; skillId?: string }
export interface Observation { itemId: string; family: string; skillId: string; strand: string; band: number; correct: boolean; unsure: boolean }
export interface BandEstimate { strand: string; band: number | null; confidence: Confidence; observations: number }

export const startBand = (grade: number) => (grade <= 5 ? 1 : grade === 6 ? 2 : 3);

/** Aim one band up after a correct answer and one band down after a miss or "not sure". */
export function targetBand(history: Observation[], start: number, bands: number[]): number {
  const last = history.at(-1);
  const wanted = last ? last.band + (last.correct ? 1 : -1) : start;
  return Math.min(Math.max(...bands), Math.max(Math.min(...bands), wanted));
}

/** Highest band with at least two correct observations at that band or harder. */
export function estimateBand(strand: string, history: Observation[]): BandEstimate {
  const observations = history.length;
  const correct = history.filter((o) => o.correct);
  const band = [4, 3, 2, 1].find((b) => correct.filter((o) => o.band >= b).length >= 2) ?? null;
  const inconsistent = band !== null && history.some((o) => !o.correct && o.band < band);
  let confidence: Confidence;
  if (observations < 2) confidence = "unknown";
  else if (band === null || inconsistent) confidence = "low";
  else if (observations >= 5) confidence = "high";
  else confidence = observations >= 3 ? "medium" : "low";
  return { strand, band, confidence, observations };
}

/** Mixed evidence that another item could settle. */
export function isAmbiguous(history: Observation[]): boolean {
  if (!history.some((o) => o.correct) || !history.some((o) => !o.correct)) return false;
  const { band } = estimateBand("", history);
  return band === null || history.some((o) => !o.correct && o.band < band);
}

/** What a teacher can do with a strand estimate. Mixed evidence suggests one band lower with support. */
export function startAdvice({ band, confidence, observations }: Pick<BandEstimate, "band" | "confidence" | "observations">): string {
  if (observations === 0) return "Not measured. A short prerequisite check runs before the first lesson.";
  if (band === null) return "Uncertain. Start near grade level with a short prerequisite check, and review the work.";
  if (confidence !== "low") return `Start at band ${band}.`;
  return band > 1 ? `Mixed evidence. Start at band ${band - 1} with support, and review the work.` : "Limited evidence. Start at band 1 with support, and review the work.";
}

/** Closest band first, then skills on the way to the learner's goal, then the skill with the least evidence. */
function pickInStrand<T extends PlacementItem>(bank: T[], history: Observation[], grade: number, focus: ReadonlySet<string>): T | null {
  const used = new Set(history.map((o) => o.family));
  const open = bank.filter((i) => !used.has(i.family));
  if (!open.length) return null;
  const target = targetBand(history, startBand(grade), bank.map((i) => i.band));
  const offRoute = (i: T) => Number(focus.size > 0 && !focus.has(i.skillId ?? ""));
  const seen = (i: T) => history.filter((o) => o.skillId === i.skillId).length;
  return [...open].sort((a, b) =>
    Math.abs(a.band - target) - Math.abs(b.band - target) || offRoute(a) - offRoute(b) || seen(a) - seen(b) || a.band - b.band)[0];
}

export interface PlacementStep<T> {
  /** Null when placement should stop. */
  item: T | null;
  /** Planned length. Grows past the minimum only while evidence is mixed. */
  total: number;
}

/**
 * Round-robin across strands up to the minimum, then spend the remaining budget on strands with mixed evidence.
 * Deterministic for a given bank and history, so an interrupted placement resumes on the same item.
 */
export function nextPlacementStep<T extends PlacementItem>(
  bank: T[], observations: Observation[], grade: number, focus: ReadonlySet<string> = new Set(),
): PlacementStep<T> {
  const strands = [...new Set(bank.map((i) => i.strand))];
  const of = (strand: string) => observations.filter((o) => o.strand === strand);
  const pick = (strand: string) => pickInStrand(bank.filter((i) => i.strand === strand), of(strand), grade, focus);
  const firstPick = (list: string[]) => {
    for (const strand of [...list].sort((a, b) => of(a).length - of(b).length)) {
      const item = pick(strand);
      if (item) return item;
    }
    return null;
  };
  const done = observations.length;

  if (done < PLACEMENT_MIN) {
    const item = firstPick(strands);
    return { item, total: item ? Math.min(PLACEMENT_MIN, bank.length) : done };
  }
  if (done < PLACEMENT_MAX) {
    const item = firstPick(strands.filter((s) => isAmbiguous(of(s))));
    if (item) return { item, total: done + 1 };
  }
  return { item: null, total: done };
}

/** A prerequisite probe is short: it only settles where on the route to start. */
export const PROBE_MAX = 6;

/**
 * Walks the unvalidated prerequisites in curriculum order. A correct answer on an unmeasured skill clears it for this route;
 * a single miss is checked with a second question. The probe ends at the first skill that stays unproven, when nothing is
 * left to ask, or at the cap. `prior` is earlier evidence, so its question families are never repeated.
 * Null on an empty probe means there is nothing worth asking.
 */
export function nextProbeItem<T extends PlacementItem>(route: string[], bank: T[], prior: Observation[], probe: Observation[]): T | null {
  if (probe.length >= PROBE_MAX) return null;
  const all = [...prior, ...probe];
  const used = new Set(all.map((o) => o.family));
  const skillId = route.find((id) => !probePositive(id, all));
  if (!skillId || evidenceFor(skillId, prior) === "negative") return null;
  const mine = all.filter((o) => o.skillId === skillId);
  if (mine.length > 1 && evidenceFor(skillId, all) === "negative") return null;
  return bank.filter((i) => i.skillId === skillId && !used.has(i.family)).sort((a, b) => a.band - b.band)[0] ?? null;
}
