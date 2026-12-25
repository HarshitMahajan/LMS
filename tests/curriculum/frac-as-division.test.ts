import { describe, expect, it } from "vitest";
import type { Item } from "@/domain/curriculum";
import { validateRelease } from "@/domain/rules/publish";
import { fracAsDivisionPack as pack } from "@/server/curriculum/frac-as-division";
import { release } from "@/server/curriculum/release";

/* Keys are re-derived from the text a student reads. Shares are found by dealing out equal pieces, not by copying n/m. */
type Q = [number, number];
type Expected = { value: Q } | { pick: (label: string) => boolean };
const eq = (a: Q, b: Q) => a[0] * b[1] === b[0] * a[1];
const parse = (text: string): Q => {
  const [n, d = 1] = text.split("/").map(Number);
  return [n, d];
};
const tokens = (text: string) => text.match(/\d+(\/\d+)?/g) ?? [];

/** Cut every object into one piece per person, deal the pieces out in turn, and count what the first person holds. */
function deal(objects: number, people: number): Q {
  const hands = Array<number>(people).fill(0);
  for (let piece = 0; piece < objects * people; piece++) hands[piece % people]++;
  expect(new Set(hands).size).toBe(1);
  return [hands[0], people];
}
function storyValue(label: string): Q {
  let m = label.match(/^(\d+) .+ shared equally by (\d+) /);
  if (m) return deal(+m[1], +m[2]);
  m = label.match(/^(\d+) .+ each get (\d+) .+ in all\?$/);
  if (m) return [Array<number>(+m[1]).fill(+m[2]).reduce((a, b) => a + b, 0), 1];
  m = label.match(/^There are (\d+) .+, and (\d+) .+ left\?$/);
  if (m) return [+m[1] - +m[2], 1];
  throw new Error(`Unknown story: ${label}`);
}

const RULES: [RegExp, (m: RegExpMatchArray) => Expected][] = [
  [/^(\d+) .+ are shared equally among (\d+) .+ How much of a /, (m) => ({ value: deal(+m[1], +m[2]) })],
  [/^A .+ (\d+) .+ equally into (\d+) .+ How many /, (m) => ({ value: deal(+m[1], +m[2]) })],
  [/^(\d+) .+ each cut into (\d+) equal pieces\. (\d+) .+ one piece from every/, (m) => {
    expect(m[2]).toBe(m[3]);
    return { value: deal(+m[1], +m[3]) };
  }],
  [/^Which division has the same value as (\d+\/\d+)\?$/, (m) => ({
    pick: (label) => {
      const [a, b] = label.split(" ÷ ").map(Number);
      return eq(deal(a, b), parse(m[1]));
    },
  })],
  [/^Which question has the answer (\d+\/\d+)\?$/, (m) => ({ pick: (label) => eq(storyValue(label), parse(m[1])) })],
  [/^A (\d+)-.+ into (\d+) equal .+ between which two whole numbers\?$/, (m) => ({
    pick: (label) => {
      const [low, high] = label.split(" and ").map(Number);
      return high === low + 1 && low * +m[2] < +m[1] && +m[1] < high * +m[2];
    },
  })],
  [/^(\d+) .+ among (\d+) .+ says each .+ gets (\d+\/\d+) of .+ right\?$/, (m) => {
    const truth = deal(+m[1], +m[2]);
    const word = eq(truth, parse(m[3])) ? "Yes." : "No.";
    return { pick: (label) => label.startsWith(word) && !label.includes("cannot") && eq(parse(label.match(/\d+\/\d+/)![0]), truth) };
  }],
  [/^(\d+) .+ among some .+ gets (\d+\/\d+) of a .+ are there\?$/, (m) => {
    const share = parse(m[2]);
    const people = Array.from({ length: 200 }, (_, i) => i + 1).filter((count) => eq([share[0] * count, share[1]], [+m[1], 1]));
    expect(people).toHaveLength(1);
    return { value: [people[0], 1] };
  }],
  [/^In which case does each person get more than 1 whole /, () => ({
    pick: (label) => {
      const [things, people] = tokens(label).map(Number);
      const [n, d] = deal(things, people);
      return n > d;
    },
  })],
];

const normal = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();
const { items, skill } = pack;

describe("frac-as-division pack", () => {
  it("passes every publish check, with the missing prerequisite stubbed", () => {
    const stub = (id: string) => ({
      skill: { ...skill, id, order: 1, prerequisites: [] },
      items: items.map((i) => ({ ...i, id: `${id}-${i.id}`, skillId: id })),
    });
    const stubs = skill.prerequisites.map(stub);
    const results = validateRelease({ ...release, skills: [...stubs.map((s) => s.skill), skill], items: [...stubs.flatMap((s) => s.items), ...items] });
    expect(results.filter((r) => !r.passed)).toEqual([]);
  });

  it("has the promised pools, varied templates and no repeated family, prompt or fraction", () => {
    const count = (pool: Item["pool"]) => items.filter((i) => i.pool === pool).length;
    expect([count("practice"), count("check"), count("retention"), count("placement"), count("public")]).toEqual([8, 15, 3, 6, 5]);
    expect(new Set(items.map((i) => i.family)).size).toBe(items.length);
    expect(new Set(items.map((i) => i.prompt)).size).toBe(items.length);
    const numbers = items.map((i) => i.family.replace(/^.*?:[a-z-]+/, ""));
    expect(new Set(numbers).size).toBe(numbers.length);
    const templates = (form: string) => items.filter((i) => i.form === form).map((i) => i.family.replace(/-\d.*$/, ""));
    expect(new Set(templates("A")).size).toBeGreaterThanOrEqual(4);
    expect(templates("B")).toEqual(templates("A"));
    expect(templates("C")).toEqual(templates("A"));
  });

  it("spreads correct positions evenly and labels every misconception", () => {
    const choices = items.filter((i) => i.choices);
    const positions = ["a", "b", "c", "d"].map((id) => choices.filter((i) => i.answer === id).length);
    expect(Math.max(...positions) - Math.min(...positions)).toBeLessThanOrEqual(1);
    const labels = { ...release.misconceptionLabels, ...pack.misconceptionLabels };
    expect(items.flatMap((i) => Object.values(i.misconceptions ?? {})).filter((code) => !labels[code])).toEqual([]);
  });

  it.each(items.map((item) => [item.id, item] as const))("%s is correct, leaks nothing and has distinct choices", (_, item) => {
    const matches = RULES.filter(([pattern]) => pattern.test(item.prompt));
    expect(matches, item.prompt).toHaveLength(1);
    const expected = matches[0][1](item.prompt.match(matches[0][0])!);
    const help = [...item.hints, item.alternateExample!];
    expect(item.hints.length).toBeGreaterThanOrEqual(2);
    if ("pick" in expected) {
      expect(item.choices!.filter((c) => expected.pick(c.label)).map((c) => c.id), item.prompt).toEqual([item.answer]);
      const labels = item.choices!.map((c) => normal(c.label));
      expect(new Set(labels).size).toBe(4);
      if (item.prompt.startsWith("Which division")) {
        const values = item.choices!.map((c) => c.label.split(" ÷ ").map(Number) as Q);
        values.forEach((a, i) => values.slice(i + 1).forEach((b) => expect(eq(a, b)).toBe(false)));
      }
      expect(Object.keys(item.misconceptions!)).toHaveLength(3);
      const key = normal(item.choices!.find((c) => c.id === item.answer)!.label);
      for (const text of help) expect(normal(text)).not.toContain(key);
    } else {
      expect(eq(parse(item.answer), expected.value), `${item.prompt} -> ${item.answer}`).toBe(true);
      expect(item.answer).toMatch(item.responseType === "whole_number" ? /^\d+$/ : /^\d+\/\d+$/);
      expect(tokens(item.explanation).some((t) => eq(parse(t), expected.value))).toBe(true);
      for (const text of help) for (const t of tokens(text)) expect(eq(parse(t), expected.value), text).toBe(false);
      for (const wrong of Object.keys(item.misconceptions!)) expect(eq(parse(wrong), expected.value)).toBe(false);
    }
  });
});
