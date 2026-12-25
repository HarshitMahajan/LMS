import { describe, expect, it } from "vitest";
import type { CurriculumRelease, Item } from "@/domain/curriculum";
import { validateRelease } from "@/domain/rules/publish";
import { fracTimesWholePack as pack } from "@/server/curriculum/frac-times-whole";
import { release } from "@/server/curriculum/release";

/* Keys are worked out again from the text a student reads, by repeated addition and by dealing out objects instead of the template formula. */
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

/** Adds the fraction to itself, one group at a time. */
const repeat = (times: string, f: Q): Q => [Array.from({ length: Number(times) }, () => f[0]).reduce((sum, n) => sum + n, 0), f[1]];
/** Deals the objects one by one into equal groups and counts those in the groups taken. */
const deal = (f: Q, total: string) => {
  const groups = Array.from({ length: f[1] }, () => 0);
  for (let i = 0; i < Number(total); i++) groups[i % f[1]]++;
  expect(new Set(groups).size, "groups are equal").toBe(1);
  return groups.slice(0, f[0]).reduce((sum, n) => sum + n, 0);
};
/** Value of "n × a/b". */
const valueOf = (label: string) => {
  const [n, f] = label.split(" × ");
  return repeat(n, read(f));
};

const RULES: Rule[] = [
  [/^Multiply: (\d+) × (\d+\/\d+)\./, (m) => ({ value: repeat(m[1], read(m[2])) })],
  [/(?:uses|runs|needs|drinks) (\d+\/\d+) (?:cup|yard|mile|liter)\b.* (?:do|in) (\d+) .+\? Write one/, (m) => ({ value: repeat(m[2], read(m[1])) })],
  [/^What is (\d+\/\d+) of (\d+)\?$/, (m) => ({ value: [deal(read(m[1]), m[2]), 1] })],
  [/^[^.]*\b(\d+) (?:eggs|students|tickets|tomato plants|chairs|pages|boats)\b[^.]*\. (?:It sells )?(\d+\/\d+) of/, (m) => ({ value: [deal(read(m[2]), m[1]), 1] })],
  [/ has (\d+) \w+ and uses (\d+\/\d+) of them .+ left\?$/, (m) => ({ value: [Number(m[1]) - deal(read(m[2]), m[1]), 1] })],
  [/^Which expression has the same value as (.+)\?$/, (m) => ({ pick: (label) => eq(valueOf(label), valueOf(m[1])) })],
  [/^Where is (.+) on a number line\?$/, (m) => ({
    pick: (label) => {
      const [low, high] = numbersIn(label);
      return gt(valueOf(m[1]), low) && gt(high, valueOf(m[1]));
    },
  })],
  [/writes (\d+) × (\d+\/\d+) = (\d+\/\d+)\. What is the mistake/, (m) => {
    const right = repeat(m[1], read(m[2]));
    return { pick: (label) => {
      if (label.startsWith("There is no mistake")) return eq(read(m[3]), right);
      if (label.includes("which gives")) return eq(fractionsIn(label)[0], right);
      return label.startsWith(`The ${m[1]} should multiply only the ${read(m[2])[0]}.`);
    } };
  }],
  [/wants to find (\d+\/\d+) of (\d+) and starts with \d+ ÷ \d+ = (\d+)\./, (m) => {
    const goal = deal(read(m[1]), m[2]);
    return { pick: (label) => {
      const [a, b] = numbersIn(label).map(([n]) => n);
      const result = label.startsWith("Multiply") ? a * b : label.startsWith("Divide") ? a / b : label.startsWith("Subtract") ? b - a : a;
      return result === goal;
    } };
  }],
];

const items = pack.items;
const pool = (name: Item["pool"]) => items.filter((i) => i.pool === name);
const keyLabel = (item: Item) => item.choices!.find((c) => c.id === item.answer)!.label;

describe("frac-times-whole pack", () => {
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
