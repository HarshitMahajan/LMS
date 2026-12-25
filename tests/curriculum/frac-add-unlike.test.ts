import { describe, expect, it } from "vitest";
import type { CurriculumRelease, Item } from "@/domain/curriculum";
import { validateRelease } from "@/domain/rules/publish";
import { fracAddUnlikePack as pack } from "@/server/curriculum/frac-add-unlike";
import { release } from "@/server/curriculum/release";

/* Keys are worked out again from the text a student reads, by counting ticks on a shared ruler instead of the template formula. */
type Q = [number, number];
const eq = (a: Q, b: Q) => a[0] * b[1] === b[0] * a[1];
const gt = (a: Q, b: Q) => a[0] * b[1] > b[0] * a[1];
const NUMBER = /\d+ \d+\/\d+|\d+\/\d+|\d+/g;
/** "3", "3/4" or "1 3/4" as a pair. */
const read = (text: string): Q => {
  const parts = text.split(/[ /]/).map(Number);
  return parts.length === 3 ? [parts[0] * parts[2] + parts[1], parts[2]] : [parts[0], parts[1] ?? 1];
};
const numbersIn = (text: string) => (text.match(NUMBER) ?? []).map(read);
const fractionsIn = (text: string) => (text.match(/\d+\/\d+/g) ?? []).map(read);
type Expected = { value: Q } | { pick: (label: string) => boolean };
type Rule = [RegExp, (m: RegExpMatchArray, item: Item) => Expected];

/** Length in ticks on a ruler with b × d ticks to the unit. */
const ticks = (a: Q, b: Q, sign: 1 | -1): Q => [a[0] * b[1] + sign * b[0] * a[1], a[1] * b[1]];
const F = "(\\d+/\\d+)";
const rule = (source: string) => new RegExp(source.replaceAll("{f}", F));

const RULES: Rule[] = [
  [rule("^Add: {f} \\+ {f}\\."), (m) => ({ value: ticks(read(m[1]), read(m[2]), 1) })],
  [rule("^Subtract: {f} − {f}\\."), (m) => ({ value: ticks(read(m[1]), read(m[2]), -1) })],
  [/^Find the missing numerator: (\d+\/\d+) \+ (\d+\/\d+) = \?\/(\d+)$/, (m) => {
    const [n, d] = ticks(read(m[1]), read(m[2]), 1);
    return { value: [n * Number(m[3]), d] };
  }],
  [rule("^What fraction makes this true\\? {f} \\+ \\? = {f}\\."), (m) => ({ value: ticks(read(m[2]), read(m[1]), -1) })],
  [/(left to walk|left in the jug|ribbon are left|left in the bag|clay are left)\? Any/, (_, item) => {
    const [start, gone, ...rest] = fractionsIn(item.prompt);
    expect(rest).toEqual([]);
    expect(gt(start, gone)).toBe(true);
    return { value: ticks(start, gone, -1) };
  }],
  [/(walk in all|in the bowl)\? Any/, (_, item) => {
    const [a, b, ...rest] = fractionsIn(item.prompt);
    expect(rest).toEqual([]);
    return { value: ticks(a, b, 1) };
  }],
  [/^What is (\d+ \d+\/\d+) \+ (\d+ \d+\/\d+)\?$/, (m) => ({ pick: (label) => eq(read(label), ticks(read(m[1]), read(m[2]), 1)) })],
  [rule("^Before you add {f} and {f}, .*Which pair"), (m) => ({
    pick: (label) => {
      const [a, b] = fractionsIn(label);
      return a[1] === b[1] && eq(a, read(m[1])) && eq(b, read(m[2]));
    },
  })],
  [rule("says {f} \\+ {f} = {f}\\. Is \\w+ correct\\?$"), (m) => {
    const [a, b, claim] = [read(m[1]), read(m[2]), read(m[3])];
    const sum = ticks(a, b, 1);
    const right = eq(claim, sum);
    return { pick: (label) => {
      const [x, y] = fractionsIn(label);
      if (label.startsWith("Yes")) return right && eq(fractionsIn(label).at(-1) ?? [0, 1], sum);
      if (label.includes("should be") || label.includes("which gives")) return eq(x, sum);
      return label.includes("is less than") && eq(x, claim) && eq(y, a) && gt(a, claim) && gt(sum, a);
    } };
  }],
  [rule("adds {f} \\+ {f} and writes {f} \\+ {f} = {f}\\. What is the mistake, if there is one\\?$"), (m) => {
    const [a, b, c, d] = m.slice(1).map(read);
    const sum = ticks(a, b, 1);
    const right = eq(a, c) && eq(b, d) && eq(read(m[5]), sum);
    return { pick: (label) => {
      if (label.startsWith("There is no mistake")) return right;
      if (label.includes("which gives")) return eq(fractionsIn(label)[0], sum);
      if (label.includes("does not work")) return c[1] % a[1] !== 0 || c[1] % b[1] !== 0;
      return label.includes("numerators did not change") && c[0] === a[0] && d[0] === b[0] && !eq(a, c) && !eq(b, d);
    } };
  }],
];

const items = pack.items;
const pool = (name: Item["pool"]) => items.filter((i) => i.pool === name);
const keyLabel = (item: Item) => item.choices!.find((c) => c.id === item.answer)!.label;

describe("frac-add-unlike pack", () => {
  it("publishes in a small release", () => {
    const packs = [pack];
    const known = new Set(packs.map((p) => p.skill.id));
    const stubs = [...new Set(packs.flatMap((p) => p.skill.prerequisites))].filter((id) => !known.has(id));
    // A stub borrows this pack's items under its own id, so only the graph and the real packs are under test.
    const mini: CurriculumRelease = {
      ...release, id: "mini",
      skills: [...packs.map((p) => p.skill), ...stubs.map((id) => ({ ...pack.skill, id, prerequisites: [] }))],
      items: [...packs.flatMap((p) => p.items), ...stubs.flatMap((id) => items.map((i) => ({ ...i, id: `${id}:${i.id}`, skillId: id })))],
    };
    expect(validateRelease(mini).filter((r) => !r.passed)).toEqual([]);
  });

  it("has full pools, parallel forms, and no family or prompt used twice", () => {
    expect(["practice", "check", "retention", "placement", "public"].map((p) => pool(p as Item["pool"]).length)).toEqual([8, 15, 3, 6, 5]);
    expect(new Set(items.map((i) => i.family)).size).toBe(items.length);
    expect(new Set(items.map((i) => i.prompt)).size).toBe(items.length);
    const shape = (form: string) => pool("check").filter((i) => i.form === form).map((i) => RULES.findIndex(([p]) => p.test(i.prompt)));
    expect(new Set(shape("A")).size).toBe(5);
    expect(shape("B")).toEqual(shape("A"));
    expect(shape("C")).toEqual(shape("A"));
  });

  it("spreads the correct choice evenly and labels every misconception", () => {
    const counts = ["a", "b", "c", "d"].map((id) => items.filter((i) => i.responseType === "multiple_choice" && i.answer === id).length);
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
    const labels = { ...release.misconceptionLabels, ...pack.misconceptionLabels };
    const used = new Set(items.flatMap((i) => Object.values(i.misconceptions ?? {})));
    expect([...used].filter((code) => !labels[code])).toEqual([]);
    expect(Object.keys(pack.misconceptionLabels).filter((code) => !used.has(code))).toEqual([]);
  });

  it.each(items.map((item) => [item.id, item] as const))("%s is correct and does not give itself away", (_, item) => {
    const matches = RULES.filter(([pattern]) => pattern.test(item.prompt));
    expect(matches, item.prompt).toHaveLength(1);
    const expected = matches[0][1](item.prompt.match(matches[0][0])!, item);
    const help = [...item.hints, item.alternateExample!];
    expect(item.hints.length).toBeGreaterThanOrEqual(2);
    expect(item.alternateExample).toBeTruthy();
    expect(Object.keys(item.misconceptions ?? {}).length).toBeGreaterThan(0);
    // The example uses different numbers from the question.
    const asked = fractionsIn(item.prompt).length ? fractionsIn(item.prompt) : numbersIn(item.prompt);
    expect(asked.every((f) => numbersIn(item.alternateExample!).some((g) => eq(f, g))), item.id).toBe(false);

    if ("pick" in expected) {
      const choices = item.choices!;
      expect(choices.filter((c) => expected.pick(c.label)).map((c) => c.id), item.prompt).toEqual([item.answer]);
      expect(Object.keys(item.misconceptions!).sort()).toEqual(choices.map((c) => c.id).filter((id) => id !== item.answer).sort());
      // Same text, or the same value where every choice is a plain number, would make two choices alike.
      const plain = choices.every((c) => /^(\d+ )?\d+\/\d+$/.test(c.label));
      const alike = (a: string, b: string) => (plain ? eq(read(a), read(b)) : a.replace(/\s/g, "") === b.replace(/\s/g, ""));
      choices.forEach((a, i) => choices.slice(i + 1).forEach((b) => expect(alike(a.label, b.label), `${a.label} | ${b.label}`).toBe(false)));
      for (const text of help) {
        expect(text.includes(keyLabel(item)), text).toBe(false);
        if (plain) expect(numbersIn(text).some((q) => eq(q, read(keyLabel(item)))), text).toBe(false);
      }
    } else {
      expect(eq(read(item.answer), expected.value), `${item.prompt} -> ${item.answer}`).toBe(true);
      if (item.responseType === "whole_number") expect(item.answer).toMatch(/^\d+$/);
      // The student form only takes n/d here, so a fraction key must never be a whole number.
      else expect(expected.value[0] % expected.value[1]).not.toBe(0);
      expect(numbersIn(item.explanation).some((q) => eq(q, expected.value)) || item.explanation.includes(item.answer)).toBe(true);
      for (const wrong of Object.keys(item.misconceptions!)) expect(eq(read(wrong), expected.value)).toBe(false);
      for (const text of help) {
        const seen = item.responseType === "whole_number" ? (text.match(/\d+/g) ?? []).map(read) : numbersIn(text);
        expect(seen.some((q) => eq(q, expected.value)), `${item.answer} in: ${text}`).toBe(false);
      }
    }
  });
});
