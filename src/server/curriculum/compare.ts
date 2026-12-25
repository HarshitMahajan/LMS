/** Comparing curriculum content, item identity, and putting a draft together with the release it changes. */
import type { FieldChange, ItemChange, ItemDraft, SkillChange, SkillContent } from "@/domain/authoring";
import type { CurriculumRelease, Item, Skill } from "@/domain/curriculum";
import { findCycle, validateRelease, type ValidationResult } from "@/domain/rules/publish";
import { MINI_LESSONS, SHORT_NAMES } from "./skills";

/* ---------- content of one skill ---------- */

/** The same object written the same way: sorted keys, and nothing where there is nothing. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined && v !== null).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, canonical(v)]));
}
const same = (a: unknown, b: unknown) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

export function toItemDraft(item: Item): ItemDraft {
  const { id, pool, form, band, family, prompt, responseType, choices, answer, explanation, misconceptions, hints, alternateExample } = item;
  return {
    id, pool, ...(form ? { form } : {}), band, family, prompt, responseType, ...(choices ? { choices } : {}), answer, explanation,
    ...(misconceptions && Object.keys(misconceptions).length ? { misconceptions } : {}), hints, ...(alternateExample ? { alternateExample } : {}),
  };
}
export const sameItem = (a: Item | ItemDraft, b: Item | ItemDraft) => same(toItemDraft(a as Item), toItemDraft(b as Item));
/** The same question under any id. */
export const sameWording = (a: Item | ItemDraft, b: Item | ItemDraft) => sameItem({ ...a, id: "" }, { ...b, id: "" });

/** What an author edits, taken from a release. `labels` starts empty because the release already knows its own. */
export function contentOf(release: CurriculumRelease, skillId: string): SkillContent | null {
  const skill = release.skills.find((s) => s.id === skillId);
  if (!skill) return null;
  const { title, objective, strand, grade, standard, prerequisites, lesson } = skill;
  return {
    skill: {
      title, objective, strand, grade, standard, prerequisites, lesson,
      shortName: skill.shortName ?? SHORT_NAMES[skillId] ?? title.toLowerCase(), miniLesson: skill.miniLesson ?? MINI_LESSONS[skillId] ?? lesson.keyIdea,
    },
    items: release.items.filter((i) => i.skillId === skillId).map(toItemDraft),
    labels: {},
  };
}
export const sameContent = (a: SkillContent | null, b: SkillContent | null) => a !== null && b !== null && same(a.skill, b.skill) && same(a.items.map((i) => toItemDraft(i as Item)), b.items.map((i) => toItemDraft(i as Item)));

/** Whether a stored release holds what the code holds. Names that older databases did not store are not a difference. */
export function sameRelease(a: Pick<CurriculumRelease, "skills" | "items" | "misconceptionLabels">, b: typeof a): boolean {
  const skill = (s: Skill, other: Skill | undefined) => ({ ...s, ...(s.shortName && other?.shortName ? {} : { shortName: undefined }), ...(s.miniLesson && other?.miniLesson ? {} : { miniLesson: undefined }), prerequisites: [...s.prerequisites].sort() });
  return a.skills.length === b.skills.length && a.items.length === b.items.length && same(a.misconceptionLabels, b.misconceptionLabels)
    && a.skills.every((s, i) => same(skill(s, b.skills[i]), skill(b.skills[i], s))) && a.items.every((item, i) => item.skillId === b.items[i].skillId && sameItem(item, b.items[i]));
}

/* ---------- item ids ---------- */

const VERSION = /\.r[0-9a-z]{6}$/;
const letters = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => "0123456789abcdefghijklmnopqrstuvwxyz"[n % 36]).join("");
/** All versions of one question share a root: "unit-rate-check-a1" and "unit-rate-check-a1.r3k9x2m". */
export const rootId = (id: string) => id.replace(VERSION, "");
export const nextVersionId = (id: string) => `${rootId(id)}.r${letters()}`;
export const newItemId = (skillId: string) => `${skillId}-n${letters()}`;

/* ---------- draft and release together ---------- */

/** Teaching order: as before, except that prerequisites always come first. */
function inOrder(skills: Skill[]): Skill[] {
  if (findCycle(skills)) return skills;
  const byId = new Map(skills.map((s) => [s.id, s]));
  const placed = new Set<Skill>();
  const place = (skill: Skill) => {
    if (placed.has(skill)) return;
    for (const id of skill.prerequisites) if (byId.has(id)) place(byId.get(id)!);
    placed.add(skill);
  };
  skills.forEach(place);
  return [...placed].map((skill, i) => ({ ...skill, order: i + 1 }));
}

/** The base release with the draft's skills in place of its own. */
export function compose(base: CurriculumRelease, changed: ReadonlyMap<string, SkillContent>, into: { id: string; title: string; publishedAt: string }): CurriculumRelease {
  const items = Map.groupBy(base.items, (i) => i.skillId);
  return {
    ...into, framework: base.framework,
    skills: inOrder(base.skills.map((s) => { const own = changed.get(s.id); return own ? { ...own.skill, id: s.id, order: s.order } : s; })),
    items: base.skills.flatMap((s) => changed.get(s.id)?.items.map((i) => ({ ...i, skillId: s.id })) ?? items.get(s.id) ?? []),
    misconceptionLabels: Object.assign({}, ...[...changed.values()].map((c) => c.labels), base.misconceptionLabels),
  };
}

const outcome = (check: string, problems: string[], ok: string): ValidationResult => ({ check, passed: !problems.length, detail: problems.length ? problems.slice(0, 5).join("; ") : ok });

/** The release validator, then the rules that only matter once people edit: known mistakes, and no return of a withdrawn item. */
export function validateDraft(release: CurriculumRelease, changed: ReadonlyMap<string, SkillContent>, retired: ReadonlySet<string>): ValidationResult[] {
  const labels = new Map<string, string>();
  const clashes: string[] = [];
  for (const [skillId, { labels: own }] of changed) {
    for (const [code, label] of Object.entries(own)) {
      if ((labels.get(code) ?? label) !== label || (release.misconceptionLabels[code] ?? label) !== label) clashes.push(`${skillId} gives "${code}" a second meaning`);
      labels.set(code, label);
    }
  }
  const unknown = release.items.flatMap((i) => Object.values(i.misconceptions ?? {}).filter((code) => !release.misconceptionLabels[code]).map((code) => `${i.id} uses the unknown mistake "${code}"`));
  return [
    ...validateRelease(release),
    outcome("Mistake labels are complete", [...clashes, ...unknown], "Every mapped mistake has one label"),
    outcome("Retired items are not reused", release.items.filter((i) => retired.has(i.id)).map((i) => `${i.id} was retired; change or remove it`), "No retired item is in this release"),
  ];
}

/** The same checks for one skill on its own, with the prerequisite graph of the whole release. */
export function checkSkill(release: CurriculumRelease, skillId: string, content: SkillContent, retired: ReadonlySet<string>): ValidationResult[] {
  const skill = release.skills.find((s) => s.id === skillId)!;
  const alone = { ...release, skills: [{ ...skill, prerequisites: [] }], items: release.items.filter((i) => i.skillId === skillId) };
  return [validateRelease({ ...release, items: [] })[0], ...validateDraft(alone, new Map([[skillId, content]]), retired).slice(1)];
}

/* ---------- differences people read ---------- */

const show = (value: unknown): string | null => {
  if (value === undefined || value === null || value === "") return null;
  if (Array.isArray(value)) return value.length ? value.map((v, i) => `${i + 1}. ${v}`).join("\n") : null;
  return String(value);
};
const POOLS = { practice: "Practice", check: "Check", retention: "Retention", placement: "Placement", public: "Public practice" };
const TYPES = { multiple_choice: "Multiple choice", whole_number: "Whole number", fraction: "Fraction" };

function skillFields(c: SkillContent, titles: (id: string) => string): Record<string, string | null> {
  const { skill: { lesson, prerequisites, ...skill } } = c;
  return {
    Title: skill.title, Objective: skill.objective, Strand: skill.strand, Grade: show(skill.grade), Standard: skill.standard, "Short name": skill.shortName,
    Prerequisites: prerequisites.length ? prerequisites.map(titles).join("\n") : null, "Small-group activity": skill.miniLesson,
    "Lesson introduction": lesson.intro, "Worked example": lesson.workedExample.problem, "Worked steps": show(lesson.workedExample.steps),
    "Worked answer": lesson.workedExample.answer, "Key idea": lesson.keyIdea,
  };
}
function itemFields(i: ItemDraft, labels: Record<string, string>): Record<string, string | null> {
  const name = (id: string) => i.choices?.find((c) => c.id === id)?.label ?? id;
  return {
    Question: i.prompt, Pool: `${POOLS[i.pool]}${i.form ? `, form ${i.form}` : ""}`, Band: show(i.band), Family: i.family, "Answer type": TYPES[i.responseType],
    Choices: show(i.choices?.map((c) => c.label)), "Correct answer": name(i.answer), Explanation: i.explanation, Hints: show(i.hints), "Different example": show(i.alternateExample),
    Mistakes: Object.entries(i.misconceptions ?? {}).map(([wrong, code]) => `${name(wrong)}: ${labels[code] ?? code}`).sort().join("\n") || null,
  };
}
function changes(before: Record<string, string | null> | null, after: Record<string, string | null> | null): FieldChange[] {
  return Object.keys(after ?? before ?? {}).flatMap((field) => {
    const [was, is] = [before?.[field] ?? null, after?.[field] ?? null];
    return was === is ? [] : [{ field, before: was, after: is }];
  });
}

interface Side { content: SkillContent; titles: (id: string) => string; labels: Record<string, string> }

export function diffSkill(skillId: string, before: Side | null, after: Side | null): SkillChange | null {
  if (!before && !after) return null;
  const old = new Map(before?.content.items.map((i) => [i.id, i]));
  const kept = new Set<string>();
  const unmatched: ItemDraft[] = [];
  const items: ItemChange[] = [];
  const entry = (kind: ItemChange["kind"], was: ItemDraft | null, is: ItemDraft | null): ItemChange => {
    const it = (is ?? was)!;
    return {
      kind, id: it.id, previousId: was && is && was.id !== is.id ? was.id : null, pool: it.pool, form: it.form ?? null, prompt: it.prompt,
      fields: changes(was && itemFields(was, before!.labels), is && itemFields(is, after!.labels)),
    };
  };
  for (const item of after?.content.items ?? []) {
    const twin = old.get(item.id);
    if (!twin) { unmatched.push(item); continue; }
    kept.add(item.id);
    // Only releases that ship with the app can differ under one id.
    if (!sameItem(twin, item)) items.push(entry("edited", twin, item));
  }
  for (const item of unmatched) {
    const twin = [...old.values()].find((i) => !kept.has(i.id) && rootId(i.id) === rootId(item.id));
    if (twin) kept.add(twin.id);
    items.push(entry(twin ? "edited" : "added", twin ?? null, item));
  }
  for (const item of old.values()) if (!kept.has(item.id)) items.push(entry("removed", item, null));

  const sequence = (side: Side | null, other: Side | null) => {
    const roots = new Set(other?.content.items.map((i) => rootId(i.id)));
    return side?.content.items.map((i) => rootId(i.id)).filter((id) => roots.has(id)).join("|") ?? "";
  };
  const fields = changes(before && skillFields(before.content, before.titles), after && skillFields(after.content, after.titles));
  const reordered = Boolean(before && after) && sequence(before, after) !== sequence(after, before);
  if (before && after && !fields.length && !items.length && !reordered) return null;
  return { skillId, title: (after ?? before)!.content.skill.title, kind: !before ? "added" : !after ? "removed" : "edited", fields, items, reordered };
}

const sideOf = (release: CurriculumRelease, skillId: string, content = contentOf(release, skillId)): Side | null => {
  if (!content) return null;
  const titles = new Map(release.skills.map((s) => [s.id, s.title]));
  return { content, titles: (id) => titles.get(id) ?? id, labels: { ...content.labels, ...release.misconceptionLabels } };
};
export const diffDraftSkill = (base: CurriculumRelease, composed: CurriculumRelease, skillId: string, content: SkillContent) => diffSkill(skillId, sideOf(base, skillId), sideOf(composed, skillId, content));

export function diffReleases(from: CurriculumRelease, to: CurriculumRelease): { skills: SkillChange[]; newMistakes: string[] } {
  const ids = [...new Set([...to.skills, ...from.skills].map((s) => s.id))];
  return {
    skills: ids.flatMap((id) => diffSkill(id, sideOf(from, id), sideOf(to, id)) ?? []),
    newMistakes: Object.entries(to.misconceptionLabels).filter(([code]) => !(code in from.misconceptionLabels)).map(([, label]) => label),
  };
}
