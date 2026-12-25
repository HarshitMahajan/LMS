/** Small authoring helpers. Each template derives its key from the numbers it prints, so prompt and key cannot drift. */
import type { Item, Skill } from "@/domain/curriculum";

export type Draft = Omit<Item, "id" | "skillId" | "pool" | "form" | "band">;

export const gcd = (a: number, b: number): number => (b === 0 ? Math.abs(a) : gcd(b, a % b));
export const lcm = (a: number, b: number) => (a * b) / gcd(a, b);

/** Multiple choice. The first option is the correct one; `at` rotates where it appears. */
export function choice(at: number, options: { label: string; code?: string }[]) {
  const ids = ["a", "b", "c", "d"];
  const shift = at % options.length;
  const ordered = options.map((_, i) => options[(i - shift + options.length) % options.length]);
  const misconceptions: Record<string, string> = {};
  ordered.forEach((o, i) => {
    if (o.code) misconceptions[ids[i]] = o.code;
  });
  return {
    responseType: "multiple_choice" as const,
    choices: ordered.map((o, i) => ({ id: ids[i], label: o.label })),
    answer: ids[ordered.indexOf(options[0])],
    misconceptions,
  };
}

/** Misconception rules for typed answers. Rules that would collide with the correct value are dropped. */
export function wrong(correct: number, rules: [number | string, string][]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const [value, code] of rules) {
    const [n, d = 1] = String(value).split("/").map(Number);
    if (Number.isInteger(n) && n >= 0 && d > 0 && Math.abs(n / d - correct) > 1e-9) map[String(value)] ??= code;
  }
  return map;
}

export interface SkillPools {
  practice: Draft[];
  forms: { A: Draft[]; B: Draft[]; C: Draft[] };
  retention: Draft[];
  placement: [band: 1 | 2 | 3 | 4, draft: Draft][];
  public: Draft[];
}

export function buildItems(skillId: string, band: 1 | 2 | 3 | 4, pools: SkillPools): Item[] {
  const make = (draft: Draft, pool: Item["pool"], id: string, itemBand = band, form?: Item["form"]): Item => ({
    ...draft, id: `${skillId}-${id}`, skillId, pool, band: itemBand, family: `${skillId}:${draft.family}`, ...(form ? { form } : {}),
  });
  return [
    ...pools.practice.map((d, i) => make(d, "practice", `practice-${i + 1}`)),
    ...(["A", "B", "C"] as const).flatMap((form) => pools.forms[form].map((d, i) => make(d, "check", `check-${form.toLowerCase()}${i + 1}`, band, form))),
    ...pools.retention.map((d, i) => make(d, "retention", `retention-${i + 1}`)),
    ...pools.placement.map(([b, d], i) => make(d, "placement", `placement-${i + 1}`, b)),
    ...pools.public.map((d, i) => make(d, "public", `public-${i + 1}`)),
  ];
}

/** Everything one skill contributes to a release. New skills live in one file each and export one of these. */
export interface SkillPack {
  skill: Skill;
  /** Used mid-sentence in routing reasons, e.g. "unit rates". */
  shortName: string;
  /** One short teacher-led activity for a small group. */
  miniLesson: string;
  /** Labels for misconception codes this pack introduces. Reuse codes from release.ts where they fit. */
  misconceptionLabels: Record<string, string>;
  items: Item[];
}
