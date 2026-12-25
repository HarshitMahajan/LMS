import { describe, expect, it } from "vitest";
import type { CurriculumRelease, Item, Skill } from "@/domain/curriculum";
import { isCorrect, misconceptionFor } from "@/domain/rules/answers";
import { validateRelease } from "@/domain/rules/publish";
import { percentOfPack as pack } from "@/server/curriculum/percent-of";
import { release } from "@/server/curriculum/release";

/*
 * Keys are found again from the text a student reads. The templates multiply; these rules search for the value
 * that makes the percent statement true, or evaluate what each choice says.
 */
const nums = (text: string) => (text.match(/\d+/g) ?? []).map(Number);
/** The only whole number that satisfies the statement. */
const only = (holds: (n: number) => boolean) => {
  const found = Array.from({ length: 2001 }, (_, i) => i).filter(holds);
  expect(found).toHaveLength(1);
  return found[0];
};
type Expected = { value: number } | { pick: (label: string) => boolean; value?: number };
type Rule = [RegExp, (n: number[], prompt: string) => Expected];

const RULES: Rule[] = [
  [/^\D+, \d+% of the .+ are .+\. Which sentence says the same thing\?$/, ([p]) => ({
    pick: (label) => {
      const m = label.match(/^(\d+) of every (\d+) /);
      return !!m && Number(m[1]) * 100 === p * Number(m[2]);
    },
  })],
  [/What percent of .+ Type the number without the % sign\.$/, ([a, b]) => ({ value: only((v) => v * b === 100 * a) })],
  [/(That is|They are|It is) \d+% (of|full).+How /, ([part, p]) => ({ value: only((all) => all > 0 && part * 100 === p * all) })],
  [/How many (spaces are empty|cans are not soup)\?$/, ([w, p]) => ({ value: only((left) => left <= w && (w - left) * 100 === p * w) })],
  [/^(A|An) [^.]+ \d+ [^.%]+[.,] .*\d+% of (the|them).* How many (?!spaces are empty|cans are not)[^?]+\?$/, ([w, p]) => ({ value: only((v) => v * 100 === p * w) })],
  [/10% of the trail is \d+ miles\. How many miles is \d+%/, ([, ten, p]) => ({ value: only((v) => v * 10 === ten * p) })],
  [/^North School has .+ Which has more bus riders\?$/, ([a, b, p]) => {
    const riders = [a, b].map((n) => only((v) => v * 100 === p * n));
    return { pick: (label) => label.startsWith(riders[0] > riders[1] ? "North" : riders[0] < riders[1] ? "South" : "They") };
  }],
  [/Which calculation gives /, ([w, p]) => ({
    pick: (label) => {
      const [a, b, c] = nums(label);
      const result = label.includes("/") ? (a * c) / b : label.includes("÷") ? a / b : label.includes("−") ? a - b : a * b;
      return result * 100 === p * w;
    },
  })],
  [/^\w+ says \d+% of \d+ is \d+, because .+ right\?$/, ([p, w, claim]) => {
    const value = only((v) => v * 100 === p * w);
    return { value, pick: (label) => nums(label).at(-1) === value && label.startsWith(value === claim ? "Yes" : "No") };
  }],
  [/ finds \d+% of \d+ and says .+ in all\. Is .+ right\?$/, ([part, p, , , claim]) => {
    const value = only((all) => all > 0 && part * 100 === p * all);
    return { value, pick: (label) => nums(label)[0] === value && label.startsWith(value === claim ? "Yes" : "No") };
  }],
];

const solve = (item: Item): Expected => {
  const matches = RULES.filter(([pattern]) => pattern.test(item.prompt));
  expect(matches, item.prompt).toHaveLength(1);
  return matches[0][1](nums(item.prompt), item.prompt);
};
const items = pack.items.map((item) => [item.id, item] as const);

describe("percent-of", () => {
  it.each(items)("%s has the key a reader would compute", (_, item) => {
    const expected = solve(item);
    if ("pick" in expected) expect(item.choices!.filter((c) => expected.pick(c.label)).map((c) => c.id), item.prompt).toEqual([item.answer]);
    else expect(Number(item.answer), item.prompt).toBe(expected.value);
  });

  it.each(items)("%s keeps the answer out of its hints and example", (_, item) => {
    const help = [...item.hints, item.alternateExample!];
    const { value } = solve(item);
    if (value !== undefined) for (const text of help) expect(nums(text), text).not.toContain(value);
    const key = item.choices?.find((c) => c.id === item.answer)?.label;
    if (key) for (const text of help) expect(text).not.toContain(key);
    expect(item.hints.length).toBeGreaterThanOrEqual(2);
    expect(new Set(item.hints).size).toBe(item.hints.length);
  });

  it.each(items)("%s has distinct choices and labelled mistakes", (_, item) => {
    const labels = { ...release.misconceptionLabels, ...pack.misconceptionLabels };
    const mistakes = Object.entries(item.misconceptions ?? {});
    expect(mistakes.length).toBeGreaterThan(0);
    for (const [wrong, code] of mistakes) {
      expect(isCorrect(item, wrong)).toBe(false);
      expect(misconceptionFor(item, wrong)).toBe(code);
      expect(labels[code], code).toBeTruthy();
    }
    if (!item.choices) return;
    const plain = item.choices.map((c) => c.label.toLowerCase().replace(/\s+/g, " ").trim());
    expect(new Set(plain).size).toBe(plain.length);
    const results = item.choices.filter((c) => c.label.includes(" = ")).map((c) => nums(c.label).at(-1));
    expect(new Set(results).size).toBe(results.length);
  });

  it("has full pools, matching forms and evenly spread keys", () => {
    const of = (pool: Item["pool"]) => pack.items.filter((i) => i.pool === pool);
    expect((["practice", "check", "retention", "placement", "public"] as const).map((p) => of(p).length)).toEqual([8, 15, 3, 6, 5]);
    expect(new Set(pack.items.map((i) => i.family)).size).toBe(pack.items.length);
    expect(new Set(pack.items.map((i) => i.prompt)).size).toBe(pack.items.length);
    const shape = (form: string) => of("check").filter((i) => i.form === form).map((i) => `${i.family.replace(/^.*?:([a-z]+-[a-z]+)-.*$/, "$1")} ${i.responseType} ${i.band} ${i.hints.length}`.replace(/^meaning-\w+/, "meaning").replace(/^whole-\w+/, "whole"));
    expect(shape("B")).toEqual(shape("A"));
    expect(shape("C")).toEqual(shape("A"));
    const spots = ["a", "b", "c", "d"].map((id) => pack.items.filter((i) => i.choices && i.answer === id).length);
    expect(Math.max(...spots) - Math.min(...spots)).toBeLessThanOrEqual(1);
  });

  it("passes release validation with stub prerequisites", () => {
    const stubs: Skill[] = pack.skill.prerequisites.map((id) => ({ ...pack.skill, id, prerequisites: [] }));
    const mini: CurriculumRelease = {
      id: "mini", title: "Mini", publishedAt: "2026-01-01T00:00:00.000Z", framework: "CCSS", skills: [...stubs, pack.skill],
      items: [...pack.items, ...stubs.flatMap((s) => pack.items.map((i) => ({ ...i, id: `${s.id}~${i.id}`, skillId: s.id })))],
      misconceptionLabels: pack.misconceptionLabels,
    };
    expect(validateRelease(mini).filter((r) => !r.passed)).toEqual([]);
  });
});
