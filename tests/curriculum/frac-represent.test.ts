import { describe, expect, it } from "vitest";
import type { CurriculumRelease, Item, Skill } from "@/domain/curriculum";
import { misconceptionFor } from "@/domain/rules/answers";
import { validateRelease } from "@/domain/rules/publish";
import type { SkillPack } from "@/server/curriculum/build";
import { fracRepresentPack } from "@/server/curriculum/frac-represent";
import { release } from "@/server/curriculum/release";

/* Keys are worked out from the words a student reads, with exact integer arithmetic and none of the templates. */
type Q = [number, number];
type Expected = { value: Q } | { pick: (label: string) => boolean };
type Rule = [RegExp, (m: RegExpMatchArray, item: Item) => Expected];
const n = Number;
const ORDINAL: Record<string, number> = { thirds: 3, fourths: 4, sixths: 6, eighths: 8 };

/** Lists the parts one by one and counts them, instead of subtracting or adding. */
const tally = (...groups: number[]) => groups.flatMap((size, i) => Array.from({ length: size }, () => i));
const outside = (whole: number, taken: number) => tally(whole).filter((_, i) => i >= taken).length;

const RULES: Rule[] = [
  [/is split into (\d+) equal \w+\. .+ (\d+) of the \w+\. What fraction/, (m) => ({ value: [n(m[2]), n(m[1])] })],
  [/is cut into (\d+) equal \w+\. .+ (\d+) of the \w+\. What fraction of the \w+ is left\?$/, (m) => ({ value: [outside(n(m[1]), n(m[2])), n(m[1])] })],
  [/ (\d+) (\w+) \w+ and (\d+) \w+ \w+, and no other \w+\. What fraction of all the \w+ are (\w+)\?$/, (m) => {
    expect(m[4]).toBe(m[2]);
    const all = tally(n(m[1]), n(m[3]));
    return { value: [all.filter((g) => g === 0).length, all.length] };
  }],
  [/^A .+ equal \w+\. Each \w+ is 1\/(\d+) of the .+ (\d+) \w+\. What fraction/, (m) => ({ value: [n(m[2]), n(m[1])] })],
  [/^One \w+ is 1\/(\d+) of a whole/, (m) => ({ value: [n(m[1]), 1] })],
  [/(\d+)\/(\d+) of a .+ How many more (\w+) of/, (m) => {
    expect(ORDINAL[m[3]]).toBe(n(m[2]));
    return { value: [outside(n(m[2]), n(m[1])), 1] };
  }],
  [/into equal (\w+) and eats (\d+) of them\. .+ writes (\d+)\/(\d+) .+ What does the (\d+) tell you\?$/, (m) => {
    expect([m[3], m[5]]).toEqual([m[2], m[4]]);
    return { pick: (label) => label.startsWith("The whole ") && label.endsWith(`cut into ${m[4]} equal ${m[1]}`) };
  }],
  [/into (\d+) \w+\. (One \w+ is much \w+ than the others|Each \w+ fits exactly on top of the others)\. .+ is 1\/(\d+) of the/, (m) => {
    expect(m[1]).toBe(m[3]);
    const right = m[2].startsWith("Each") ? /^Yes\b.* are all the same size$/ : /^No\b.*not all the same size$/;
    return { pick: (label) => right.test(label) };
  }],
  [/ has (\d+) \w+ \w+ and (\d+) \w+ (\w+), and no others\. \w+ says (\d+)\/(\d+) /, (m) => {
    const total = tally(n(m[1]), n(m[2])).length;
    const right = same([n(m[4]), n(m[5])], [n(m[1]), total]);
    if (!right) expect([m[4], m[5]]).toEqual([m[1], m[2]]);
    return { pick: (label) => label === (right ? `Nothing, because ${m[4]}/${m[5]} is correct` : `The bottom number should count all ${total} ${m[3]}`) };
  }],
  [/^Which story tells you for sure that (\d+)\/(\d+) of a/, (m) => ({
    pick: (label) => {
      const [, d, size, eaten] = label.match(/cut into (\d+) (equal )?.+?\. (\d+) (?:is|are) eaten/)!;
      return Boolean(size) && n(eaten) * n(m[2]) === n(m[1]) * n(d);
    },
  })],
];

const pack: SkillPack = fracRepresentPack;
const items = pack.items;
const parse = (text: string): Q => {
  const [a, b = 1] = text.split("/").map(Number);
  return [a, b];
};
const same = (a: Q, b: Q) => a[0] * b[1] === b[0] * a[1];
const pool = (name: Item["pool"]) => items.filter((i) => i.pool === name);

describe("frac-represent pack", () => {
  it("passes the publish checks as a mini release", () => {
    const stubs: Skill[] = pack.skill.prerequisites.map((id) => ({ ...pack.skill, id, prerequisites: [] }));
    const mini: CurriculumRelease = { ...release, id: "mini", skills: [pack.skill], items, misconceptionLabels: pack.misconceptionLabels };
    expect(stubs).toEqual([]);
    expect(validateRelease(mini).filter((r) => !r.passed)).toEqual([]);
  });

  it("has full pools with no repeated family or prompt, and spreads the correct choice", () => {
    expect((["practice", "check", "retention", "placement", "public"] as const).map((p) => pool(p).length)).toEqual([8, 15, 3, 6, 5]);
    expect(new Set(items.map((i) => i.family)).size).toBe(items.length);
    expect(new Set(items.map((i) => i.prompt)).size).toBe(items.length);
    const spots = ["a", "b", "c", "d"].map((id) => items.filter((i) => i.choices && i.answer === id).length);
    expect(Math.max(...spots) - Math.min(...spots)).toBeLessThanOrEqual(1);
  });

  it("uses the same task order in every check form", () => {
    const shape = (form: string) => pool("check").filter((i) => i.form === form).map((i) => RULES.findIndex(([p]) => p.test(i.prompt)));
    expect(new Set(shape("A")).size).toBe(5);
    expect(shape("B")).toEqual(shape("A"));
    expect(shape("C")).toEqual(shape("A"));
  });

  it("labels every misconception code", () => {
    const labels = { ...release.misconceptionLabels, ...pack.misconceptionLabels };
    for (const item of items) for (const code of Object.values(item.misconceptions ?? {})) expect(labels[code], code).toBeTruthy();
  });

  it("stays inside grade 3 denominators and off the 3/4 shown as the answer format", () => {
    for (const item of items) {
      for (const f of item.prompt.match(/\d+\/\d+/g) ?? []) if (!item.prompt.includes(" says ")) expect([2, 3, 4, 6, 8]).toContain(parse(f)[1]);
      if (item.responseType !== "fraction") continue;
      expect([2, 3, 4, 6, 8]).toContain(parse(item.answer)[1]);
      expect(same(parse(item.answer), [3, 4])).toBe(false);
    }
  });

  it.each(items.map((i) => [i.id, i] as const))("%s is correct and keeps its answer out of the help", (_, item) => {
    const matches = RULES.filter(([p]) => p.test(item.prompt));
    expect(matches, item.prompt).toHaveLength(1);
    const expected = matches[0][1](item.prompt.match(matches[0][0])!, item);
    const help = [...item.hints, item.alternateExample!];
    expect(item.hints.length).toBeGreaterThanOrEqual(2);
    expect(help.every(Boolean)).toBe(true);
    expect(item.explanation.length).toBeGreaterThan(20);

    if ("pick" in expected) {
      const labels = item.choices!.map((c) => c.label.trim().toLowerCase());
      expect(item.choices!.filter((c) => expected.pick(c.label)).map((c) => c.id), item.prompt).toEqual([item.answer]);
      expect(new Set(labels).size).toBe(4);
      expect(Object.keys(item.misconceptions!).sort()).toEqual(item.choices!.map((c) => c.id).filter((id) => id !== item.answer).sort());
      const right = item.choices!.find((c) => c.id === item.answer)!.label;
      for (const text of help) expect(text.toLowerCase()).not.toContain(right.toLowerCase());
      return;
    }
    expect(same(parse(item.answer), expected.value), `${item.prompt} -> ${item.answer}`).toBe(true);
    expect(item.answer).toMatch(item.responseType === "fraction" ? /^\d+\/\d+$/ : /^\d+$/);
    expect(Object.keys(item.misconceptions!).length).toBeGreaterThanOrEqual(2);
    for (const slip of Object.keys(item.misconceptions!)) expect(misconceptionFor(item, slip), slip).toBeTruthy();
    for (const text of help) {
      if (item.responseType === "fraction") for (const f of text.match(/\d+\/\d+/g) ?? []) expect(same(parse(f), expected.value), text).toBe(false);
      else expect(text.match(/\d+/g) ?? [], text).not.toContain(item.answer);
    }
  });
});
