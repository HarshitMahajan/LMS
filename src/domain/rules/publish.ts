/** Release validation: nothing is published unless the graph is sound and the item pools are sufficient. */
import type { CurriculumRelease, Item } from "../curriculum";
import { POLICY } from "../enums";
import { isCorrect, isWellFormed, misconceptionFor } from "./answers";

export const POOL_MINIMUM = { practice: 8, placement: 6, public: 5 } as const;
export const FORMS = ["A", "B", "C"] as const;

export interface ValidationResult { check: string; passed: boolean; detail: string }

export function findCycle(skills: { id: string; prerequisites: string[] }[]): string[] | null {
  const byId = new Map(skills.map((s) => [s.id, s]));
  const state = new Map<string, "visiting" | "done">();
  const path: string[] = [];
  const visit = (id: string): string[] | null => {
    if (state.get(id) === "done") return null;
    if (state.get(id) === "visiting") return [...path.slice(path.indexOf(id)), id];
    state.set(id, "visiting");
    path.push(id);
    for (const pre of byId.get(id)?.prerequisites ?? []) {
      const cycle = visit(pre);
      if (cycle) return cycle;
    }
    path.pop();
    state.set(id, "done");
    return null;
  };
  for (const skill of skills) {
    const cycle = visit(skill.id);
    if (cycle) return cycle;
  }
  return null;
}

const distinct = (items: Item[]) => new Set(items.map((i) => i.family)).size === items.length;

export function validateRelease(release: CurriculumRelease): ValidationResult[] {
  const { skills, items } = release;
  const result = (check: string, problems: string[], ok: string): ValidationResult => ({
    check, passed: problems.length === 0, detail: problems.length ? problems.slice(0, 5).join("; ") : ok,
  });

  const cycle = findCycle(skills);
  const ids = new Set(skills.map((s) => s.id));
  const unknown = skills.flatMap((s) => s.prerequisites.filter((p) => !ids.has(p)).map((p) => `${s.id} requires unknown skill ${p}`));
  const standards = skills.filter((s) => !/^CCSS \d\.[A-Z]{1,3}\.[A-Z]\.\d[a-d]?$/.test(s.standard)).map((s) => `${s.id}: ${s.standard}`);

  const practice: string[] = [];
  const checks: string[] = [];
  const retention: string[] = [];
  const other: string[] = [];
  for (const skill of skills) {
    const mine = items.filter((i) => i.skillId === skill.id);
    const pool = (name: Item["pool"]) => mine.filter((i) => i.pool === name);
    if (pool("practice").length < POOL_MINIMUM.practice) practice.push(`${skill.id} has ${pool("practice").length} practice items`);
    if (pool("practice").some((i) => i.hints.length < 2 || !i.alternateExample)) practice.push(`${skill.id} has a practice item without two hints and an example`);
    for (const form of FORMS) {
      const set = pool("check").filter((i) => i.form === form);
      if (set.length !== POLICY.checkLength || !distinct(set)) checks.push(`${skill.id} form ${form} needs ${POLICY.checkLength} distinct families`);
    }
    if (!distinct(pool("check"))) checks.push(`${skill.id} repeats a family across forms`);
    const delayed = pool("retention");
    const exposed = new Set(mine.filter((i) => i.pool !== "retention").map((i) => i.family));
    if (delayed.length < POLICY.retentionLength || !distinct(delayed) || delayed.some((i) => exposed.has(i.family))) {
      retention.push(`${skill.id} needs ${POLICY.retentionLength} unexposed delayed items`);
    }
    for (const name of ["placement", "public"] as const) {
      if (pool(name).length < POOL_MINIMUM[name]) other.push(`${skill.id} has ${pool(name).length} ${name} items`);
    }
  }

  const format = items.flatMap((i) => {
    if (!isWellFormed(i.responseType, i.answer, i.choices?.map((c) => c.id)) || !isCorrect(i, i.answer)) return [`${i.id} has an invalid key`];
    const conflicting = Object.keys(i.misconceptions ?? {}).filter((wrong) => misconceptionFor(i, wrong) === null);
    return conflicting.length ? [`${i.id} maps a correct answer as a mistake`] : [];
  });
  const duplicates = items.length - new Set(items.map((i) => i.id)).size;

  return [
    result("Prerequisite graph is acyclic", [...(cycle ? [`cycle: ${cycle.join(" > ")}`] : []), ...unknown], `${skills.length} skills, no cycles`),
    result("Standards references are valid", standards, "Every skill cites a standard code"),
    result("Guided practice is complete", practice, `At least ${POOL_MINIMUM.practice} items with hints per skill`),
    result("Independent forms are parallel and disjoint", checks, "Three five-item forms per skill"),
    result("Delayed samples are unexposed", retention, "Three distinct delayed items per skill"),
    result("Placement and public pools are sufficient", other, "Placement and public samples meet the minimums"),
    result("Answer keys and formats are valid", [...format, ...(duplicates ? [`${duplicates} duplicate item ids`] : [])], `${items.length} items checked`),
  ];
}
