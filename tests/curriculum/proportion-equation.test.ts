import { describe, expect, it } from "vitest";
import type { CurriculumRelease, Item, Skill } from "@/domain/curriculum";
import { misconceptionFor } from "@/domain/rules/answers";
import { validateRelease } from "@/domain/rules/publish";
import { percentChangePack } from "@/server/curriculum/percent-change";
import { proportionEquationPack } from "@/server/curriculum/proportion-equation";
import { solveProportionPack } from "@/server/curriculum/solve-proportion";

/*
 * Two parts. First, the equation keys are checked from the printed text: an answer must satisfy the relationship and
 * be the only one that does, and equations are tested on pairs of values. No key is read from the templates.
 * Second, the checks that apply to every item run once over all three proportion packs (this one, solve-proportion, percent-change).
 */
type Expected = { solves: (n: number, d: number) => boolean } | { pick: (label: string) => boolean };
type Rule = [RegExp, (m: RegExpMatchArray, item: Item) => Expected];
const n = Number;

/** Works out y for a given x from an equation such as "c = 9t", "c = t + 40", "y = (1/4)x" or "y = 4 ÷ x". */
function evaluate(equation: string, x: number): { left: string; right: string; value: number } {
  const linear = /^(\w) = (\d*)(\w)(?: \+ (\d+))?$/.exec(equation);
  if (linear) return { left: linear[1], right: linear[3], value: (linear[2] ? n(linear[2]) : 1) * x + n(linear[4] ?? 0) };
  const fraction = /^(\w) = \((\d+)\/(\d+)\)(\w)$/.exec(equation);
  if (fraction) return { left: fraction[1], right: fraction[4], value: (n(fraction[2]) * x) / n(fraction[3]) };
  const inverse = /^(\w) = (\d+) ÷ (\w)$/.exec(equation);
  if (inverse) return { left: inverse[1], right: inverse[3], value: n(inverse[2]) / x };
  throw new Error(`Unreadable equation ${equation}`);
}
/** True when the pair (x, y) makes the equation true, whichever letter is alone on the left. */
function holds(equation: string, xName: string, x: number, y: number) {
  const { left } = evaluate(equation, 1);
  return left === xName ? evaluate(equation, y).value === x : evaluate(equation, x).value === y;
}

const RULES: Rule[] = [
  [/^The equation \w = (\d+)\w gives .+ What does the \d+ tell you\?$/, (m) => ({
    pick: (label) => label.includes(m[1]) && (/^Each (muffin costs|box holds)/.test(label) || label.endsWith("in each minute")),
  })],
  [/^(\d+) [^.]*?\$?(\d+)\D*\. Let (\w) be .+ and let (\w) be .+ Which equation is correct\?$/, (m) => ({
    pick: (label) => [1, 2, 10].every((times) => holds(label, m[4], n(m[1]) * times, n(m[2]) * times)),
  })],
  [/The table has these rows: (.+)\. Which equation fits every row\?$/, (m) => ({
    pick: (label) => [...m[1].matchAll(/(\w) = (\d+), \w = (\d+)/g)].every((row) => holds(label, row[1], n(row[2]), n(row[3]))),
  })],
  // Forward: the known value is of the variable next to the number, so count up in steps instead of multiplying.
  [/^The equation \w = (\d+)\w gives .+\. How many (?:miles does the bus travel in|dollars do|pages does it make in) (\d+) /, (m) => {
    let total = 0;
    for (let i = 0; i < n(m[2]); i++) total += n(m[1]);
    return { solves: (v, d) => v === total * d };
  }],
  [/^The equation \w = (\d+)\w gives .+\. (?:How many (?:hours|gallons)|A group|A library|After how many days|A garden)\D+(\d+)/, (m) => ({ solves: (v, d) => v * n(m[1]) === n(m[2]) * d })],
  [/^(\d+) \D+ use (\d+) .+ What is k\? Write a fraction\.$/, (m) => ({ solves: (v, d) => v * n(m[1]) === n(m[2]) * d })],
  [/proportional to .+, so \w = k\w\. \D*(\d+)\D+?(\d+)[^.]*\. \D+(\d+)\D+\?$/, (m) => ({ solves: (v, d) => v * n(m[1]) === n(m[2]) * n(m[3]) * d })],
  [/^Each .+? (\d+) .+ uses (\w) for the number of .+ and (\w) for the number of .+ and writes (.+?)\. .+ is true\?$/, (m) => ({
    pick: (label) => {
      const claimed = /It should be (.+)\.$/.exec(label)?.[1] ?? m[4];
      return [1, 2, 5].every((ones) => holds(claimed, m[3], ones, Array.from({ length: ones }, () => n(m[1])).reduce((a, b) => a + b)));
    },
  })],
  [/^Which equation shows that \w is proportional to \w\?$/, () => ({ pick: (label) => [1, 2, 3].every((x) => Math.abs(evaluate(label, 2 * x).value - 2 * evaluate(label, x).value) < 1e-9) })],
];

const check = (item: Item, rules: Rule[]) => {
  const matches = rules.filter(([pattern]) => pattern.test(item.prompt));
  expect(matches, item.prompt).toHaveLength(1);
  const expected = matches[0][1](item.prompt.match(matches[0][0])!, item);
  if ("pick" in expected) {
    expect(item.choices!.filter((c) => expected.pick(c.label)).map((c) => c.id), item.prompt).toEqual([item.answer]);
    return;
  }
  const [value, d = 1] = item.answer.split("/").map(Number);
  expect(expected.solves(value, d), `${item.prompt} -> ${item.answer}`).toBe(true);
  if (item.responseType === "whole_number") expect(Array.from({ length: 3000 }, (_, v) => v).filter((v) => expected.solves(v, 1))).toEqual([value]);
};

describe("proportion-equation keys", () => {
  it.each(proportionEquationPack.items.map((i) => [i.id, i] as const))("%s", (_, item) => check(item, RULES));
});

const packs = [proportionEquationPack, solveProportionPack, percentChangePack];
const all = packs.flatMap((p) => p.items);
const tokens = (text: string): string[] => text.match(/\d+(?:\.\d+)?(?:\/\d+)?/g) ?? [];
const valueOf = (token: string) => {
  const [a, b = 1] = token.split("/").map(Number);
  return a / b;
};
const same = (a: number, b: number) => Math.abs(a - b) < 1e-9;
const keyLabel = (item: Item) => item.choices?.find((c) => c.id === item.answer)?.label ?? item.answer;

/** Two labels are the same choice when they match after trimming, or when both are sums that come to the same value. */
function normalise(label: string) {
  const sum = /^(\d+) ([×+−]) (\d+(?:\.\d+)?)$/.exec(label);
  if (!sum) return label.toLowerCase().replace(/[\s.]+/g, " ").trim();
  const [a, b] = [n(sum[1]), n(sum[3])];
  return String(Math.round((sum[2] === "×" ? a * b : sum[2] === "+" ? a + b : a - b) * 1000) / 1000);
}

describe("every item in the three proportion packs", () => {
  it.each(all.map((i) => [i.id, i] as const))("%s keeps its answer out of the support and has sound wrong answers", (_, item) => {
    const label = keyLabel(item);
    const asked = tokens(item.prompt);
    const secret = item.choices ? tokens(label).filter((t) => !asked.includes(t)) : [item.answer];
    expect(item.hints.length).toBeGreaterThanOrEqual(2);
    expect(item.alternateExample).toBeTruthy();
    for (const text of [...item.hints, item.alternateExample!]) {
      expect(text).not.toContain(label.length > 3 ? label : `= ${label}.`);
      for (const token of tokens(text)) for (const s of secret) {
        expect(same(valueOf(token), valueOf(s)) || same(valueOf(token), valueOf(s) * 100), `${item.id}: "${text}" shows ${s}`).toBe(false);
      }
    }
    // The support should use other numbers than the question, and the question should not print a typed answer.
    expect(item.alternateExample).not.toBe(item.prompt);
    if (!item.choices) expect(asked.map(valueOf).some((v) => same(v, valueOf(item.answer))), item.prompt).toBe(false);

    const codes = Object.entries(item.misconceptions ?? {});
    expect(codes.length).toBeGreaterThan(0);
    for (const [answer] of codes) expect(misconceptionFor(item, answer)).not.toBeNull();
    if (item.choices) {
      expect(item.choices).toHaveLength(4);
      expect(new Set(item.choices.map((c) => normalise(c.label))).size).toBe(4);
      expect(codes).toHaveLength(3);
    }
    const text = JSON.stringify(item);
    expect(text).not.toMatch(/NaN|undefined|Infinity|\d\.\d{3,}/);
  });

  it("uses only labelled misconception codes", () => {
    const shared = ["added-same-amount", "scaled-one-quantity", "wrong-part", "part-whole-mixup", "subtracted-instead", "multiplied-instead", "inverted-rate", "stopped-at-unit-rate", "additive-pattern"];
    for (const pack of packs) {
      const known = new Set([...shared, ...Object.keys(pack.misconceptionLabels)]);
      const used = new Set(pack.items.flatMap((i) => Object.values(i.misconceptions ?? {})));
      expect([...used].filter((c) => !known.has(c))).toEqual([]);
      expect(Object.keys(pack.misconceptionLabels).filter((c) => !used.has(c))).toEqual([]);
    }
  });

  it("has full pools, parallel forms and evenly spread correct choices", () => {
    for (const { items } of packs) {
      const pool = (name: Item["pool"]) => items.filter((i) => i.pool === name);
      expect([pool("practice"), pool("check"), pool("retention"), pool("placement"), pool("public")].map((p) => p.length)).toEqual([8, 15, 3, 6, 5]);
      expect(new Set(items.map((i) => i.family)).size).toBe(items.length);
      const shape = (form: string) => pool("check").filter((i) => i.form === form).map((i) => i.responseType);
      expect(shape("B")).toEqual(shape("A"));
      expect(shape("C")).toEqual(shape("A"));
      const positions = ["a", "b", "c", "d"].map((id) => items.filter((i) => i.choices && i.answer === id).length);
      expect(Math.max(...positions) - Math.min(...positions), positions.join()).toBeLessThanOrEqual(1);
    }
    expect(new Set(all.map((i) => i.prompt)).size).toBe(all.length);
  });

  it("passes the publish rules as a small release", () => {
    const stub = (id: string): Skill => ({ ...proportionEquationPack.skill, id, prerequisites: [] });
    const stubs = ["constant-proportionality", "percent-of"];
    const release: CurriculumRelease = {
      id: "proportions-test", title: "Test", publishedAt: "2026-01-01T00:00:00.000Z", framework: "CCSS",
      skills: [...stubs.map(stub), ...packs.map((p) => p.skill)],
      items: [...all, ...stubs.flatMap((id) => proportionEquationPack.items.map((i) => ({ ...i, id: `${id}-${i.id}`, skillId: id })))],
      misconceptionLabels: Object.assign({}, ...packs.map((p) => p.misconceptionLabels)),
    };
    expect(validateRelease(release).filter((r) => !r.passed)).toEqual([]);
  });
});
