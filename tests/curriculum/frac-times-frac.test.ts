import { describe, expect, it } from "vitest";
import type { CurriculumRelease, Item } from "@/domain/curriculum";
import { validateRelease } from "@/domain/rules/publish";
import { fracTimesFracPack as pack } from "@/server/curriculum/frac-times-frac";
import { fracAddUnlikePack } from "@/server/curriculum/frac-add-unlike";
import { fracTimesWholePack } from "@/server/curriculum/frac-times-whole";
import { release } from "@/server/curriculum/release";

/* Keys are worked out again from the text a student reads, by counting boxes in a grid instead of the template formula. */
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

/** Draws a unit square cut by both denominators and counts the boxes in the overlap. */
const overlap = (x: Q, y: Q): Q => {
  let inside = 0;
  let all = 0;
  // A side longer than 1 reaches past the unit square, so count boxes on a larger sheet.
  for (let row = 0; row < Math.max(x[0], x[1]); row++) {
    for (let col = 0; col < Math.max(y[0], y[1]); col++) {
      if (row < x[1] && col < y[1]) all++;
      if (row < x[0] && col < y[0]) inside++;
    }
  }
  return [inside, all];
};
const two = (item: Item): [Q, Q] => {
  const found = fractionsIn(item.prompt);
  expect(found, item.prompt).toHaveLength(2);
  return [found[0], found[1]];
};
const product = (label: string) => {
  const [x, y] = label.split(" × ").map(read);
  return overlap(x, y);
};

const RULES: Rule[] = [
  [/^Multiply: (.+ × .+?)\. Any/, (m) => ({ value: product(m[1]) })],
  [/What fraction of (?:the whole|all the) .+\? Any/, (_, item) => ({ value: overlap(...two(item)) })],
  [/^A square is cut into (\d+) equal rows and (\d+) equal columns\..* (\d+) rows tall and (\d+) columns wide\./, (m) => {
    const [rows, cols, tall, wide] = m.slice(1).map(Number);
    expect(tall <= rows && wide <= cols).toBe(true);
    return { value: overlap([tall, rows], [wide, cols]) };
  }],
  [/^A rectangular .+ long and .+ wide\. What is its area/, (_, item) => ({ value: overlap(...two(item)) })],
  [/^Find the missing numerator: (\d+\/\d+) × \?\/(\d+) = (\d+\/\d+)$/, (m) => {
    const fits = Array.from({ length: 30 }, (_, n) => n).filter((n) => eq(overlap(read(m[1]), [n, Number(m[2])]), read(m[3])));
    expect(fits).toHaveLength(1);
    return { value: [fits[0], 1] };
  }],
  [/Which expression gives/, (_, item) => {
    const [whole, part] = two(item);
    const goal = overlap(part, whole);
    return { pick: (label) => {
      const [x, y] = fractionsIn(label);
      if (label.includes("×")) return eq(overlap(x, y), goal);
      if (label.includes("÷")) return eq([x[0] * y[1], x[1] * y[0]], goal);
      return eq([x[0] * y[1] + (label.includes("+") ? 1 : -1) * y[0] * x[1], x[1] * y[1]], goal);
    } };
  }],
  [/^How does (\d+\/\d+) × (\d+\/\d+) compare with (\d+\/\d+)\?$/, (m) => {
    const [value, base] = [overlap(read(m[1]), read(m[2])), read(m[3])];
    expect(m[2]).toBe(m[3]);
    const word = gt(value, base) ? "greater than" : eq(value, base) ? "equal to" : "less than";
    return { pick: (label) => label.startsWith(`It is ${word} ${m[3]},`) };
  }],
  [/^Which product is greater than (\d+\/\d+)\?$/, (m) => ({ pick: (label) => gt(product(label), read(m[1])) })],
  [/writes (\d+\/\d+ × \d+\/\d+) = (\d+\/\d+)\. What is the mistake/, (m, item) => {
    const right = product(m[1]);
    // A correction offered in a choice must differ from the work shown.
    for (const c of item.choices!) expect(c.label.includes(`gives ${m[2]}`), c.label).toBe(false);
    return { pick: (label) => {
      if (label.startsWith("There is no mistake")) return eq(read(m[2]), right);
      if (label.includes("which gives")) return eq(fractionsIn(label)[0], right);
      return label.startsWith("The denominators should be multiplied too") && Number(label.match(/(\d+)\.$/)![1]) === right[1];
    } };
  }],
];

const items = pack.items;
const pool = (name: Item["pool"]) => items.filter((i) => i.pool === name);
const keyLabel = (item: Item) => item.choices!.find((c) => c.id === item.answer)!.label;

describe("frac-times-frac pack", () => {
  it("publishes in a small release", () => {
    const packs = [fracAddUnlikePack, fracTimesWholePack, pack];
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
