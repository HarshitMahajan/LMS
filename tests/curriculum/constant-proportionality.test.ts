import { describe, expect, it } from "vitest";
import type { CurriculumRelease, Item, Skill } from "@/domain/curriculum";
import { isCorrect, misconceptionFor } from "@/domain/rules/answers";
import { validateRelease } from "@/domain/rules/publish";
import { constantProportionalityPack as pack } from "@/server/curriculum/constant-proportionality";
import { percentOfPack } from "@/server/curriculum/percent-of";
import { release } from "@/server/curriculum/release";
import { unitRateFractionsPack } from "@/server/curriculum/unit-rate-fractions";

/*
 * The templates start from k and build the numbers. These rules start from the printed numbers: a key is right only
 * if key × x gives y in every printed row, and an equation choice is right only if it reproduces every row.
 */
type Q = [number, number];
type Row = readonly [x: number, y: number];
const n = Number;
const same = (a: Q, b: Q) => a[0] * b[1] === b[0] * a[1];
const values = (text: string): Q[] => (text.match(/\d+(\/\d+)?/g) ?? []).map((t) => [n(t.split("/")[0]), n(t.split("/")[1] ?? 1)]);
const rowsIn = (text: string): Row[] => [...text.matchAll(/x = (\d+)(?: pounds costs|,) y = (\d+)/g)].map((m) => [n(m[1]), n(m[2])]);
const fits = (k: Q, rows: Row[]) => rows.length > 0 && rows.every(([x, y]) => k[0] * x === y * k[1]);
/** Evaluates the right side of a printed equation at x. */
const evaluate = (equation: string, x: number): number => {
  let m = equation.match(/y = (\d+)x ÷ (\d+)/);
  if (m) return (n(m[1]) * x) / n(m[2]);
  m = equation.match(/y = (\d+)x/);
  if (m) return n(m[1]) * x;
  m = equation.match(/y = \((\d+)\/(\d+)\)x/);
  if (m) return (n(m[1]) * x) / n(m[2]);
  m = equation.match(/y = x ([+−÷]) (\d+)/);
  if (!m) throw new Error(equation);
  return m[1] === "+" ? x + n(m[2]) : m[1] === "−" ? x - n(m[2]) : x / n(m[2]);
};
type Expected = { holds: (key: Q) => boolean } | { pick: (label: string) => boolean; value?: Q };
type Rule = [RegExp, (prompt: string) => Expected];

const RULES: Rule[] = [
  [/^In a proportional table, .+ constant of proportionality k in y = kx\? Write/, (p) => ({ holds: (k) => fits(k, rowsIn(p)) })],
  // In every story with "Let y be", the quantity that x counts is named again, which fixes the order.
  [/Let y be .+ and x be the .+ What is the constant/, (p) => {
    const [story, rest] = p.split(" Let y be ");
    const mix = story.match(/uses (\d+) scoops of (\w+) for every (\d+) scoops of (\w+)\./);
    if (mix) {
      const amount: Record<string, number> = { [mix[2]]: n(mix[1]), [mix[4]]: n(mix[3]) };
      const [y, x] = [...rest.matchAll(/scoops of (\w+)/g)].map((m) => amount[m[1]]);
      return { holds: (k) => fits(k, [[x, y]]) };
    }
    const xNoun = rest.match(/ and x be the number of (\w+)\./)![1];
    const x = n(story.match(new RegExp(`(\\d+) ${xNoun}`))![1]);
    const y = values(story).map(([v]) => v).filter((v) => v !== x);
    expect(y).toHaveLength(1);
    return { holds: (k) => fits(k, [[x, y[0]]]) };
  }],
  [/^(In the equation y = x ÷ \d+, |The equation y = \d+x ÷ \d+ gives .+ constant of proportionality)/, (p) => {
    const rows = [60, 120, 840].map((x) => [x, evaluate(p, x)] as const);
    return { holds: (k) => fits(k, rows) };
  }],
  [/^The equation y = \d+x gives .+ What does the \d+ tell you\?$/, (p) => {
    const k = n(p.match(/y = (\d+)x/)![1]);
    // y for one x is k, so the sentence must pair k of y with each single x.
    const each = new RegExp(`^(Each ticket costs \\$${k}|The car travels ${k} miles each hour|The printer makes ${k} pages each minute|The hose puts in ${k} gallons each minute|Each bag weighs ${k} pounds|You climb ${k} steps for each floor|Each sheet has ${k} stickers)$`);
    return { pick: (label) => each.test(label) };
  }],
  [/^A proportional table has the rows .+ Which equation matches both rows\?$/, (p) => ({
    value: [rowsIn(p)[0][1], rowsIn(p)[0][0]], pick: (label) => rowsIn(p).every(([x, y]) => evaluate(label, x) === y),
  })],
  [/^The proportional relationship y = kx has the rows .+ Is \w+ right\?$/, (p) => {
    const claim = n(p.match(/says k = (\d+)/)![1]);
    const rows = rowsIn(p);
    return {
      value: [rows[0][1] / rows[0][0], 1],
      pick: (label) => fits(values(label).at(-1)!, rows) && label.startsWith(fits([claim, 1], rows) ? "Yes" : "No"),
    };
  }],
  [/^A chart shows that 2 yards is 6 feet and 5 yards is 15 feet\./, (p) => {
    const [a, b, c, d] = values(p).map(([v]) => v);
    const [lin, max] = [b * c === d * a, a * d === c * b];
    return { pick: (label) => label.startsWith(lin && max ? "Both" : lin ? "Only Lin" : max ? "Only Max" : "Neither") };
  }],
  [/^Each choice shows a proportional relationship .+ greatest constant/, () => {
    const constant = (label: string) => {
      const rows = rowsIn(label);
      return rows.length ? rows[0][1] / rows[0][0] : evaluate(label, 1);
    };
    const item = pack.items.find((i) => i.prompt.startsWith("Each choice shows"))!;
    const top = Math.max(...item.choices!.map((c) => constant(c.label)));
    return { value: [top, 1], pick: (label) => constant(label) === top };
  }],
];

const solve = (item: Item): Expected => {
  const matches = RULES.filter(([pattern]) => pattern.test(item.prompt));
  expect(matches, item.prompt).toHaveLength(1);
  return matches[0][1](item.prompt);
};
const items = pack.items.map((item) => [item.id, item] as const);

describe("constant-proportionality", () => {
  it.each(items)("%s has the key a reader would compute", (_, item) => {
    const expected = solve(item);
    if ("pick" in expected) expect(item.choices!.filter((c) => expected.pick(c.label)).map((c) => c.id), item.prompt).toEqual([item.answer]);
    else {
      expect(expected.holds(values(item.answer)[0]), `${item.prompt} -> ${item.answer}`).toBe(true);
      expect(item.answer).toMatch(item.responseType === "whole_number" ? /^\d+$/ : /^\d+\/\d+$/);
      for (const wrong of Object.keys(item.misconceptions ?? {})) expect(expected.holds(values(wrong)[0])).toBe(false);
    }
  });

  it.each(items)("%s keeps the answer out of its hints and example", (_, item) => {
    const help = [...item.hints, item.alternateExample!];
    const expected = solve(item);
    const value = "holds" in expected ? values(item.answer)[0] : expected.value;
    if (value) for (const text of help) expect(values(text).some((v) => same(v, value)), text).toBe(false);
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
    const results = item.choices.filter((c) => c.label.includes("so k = ")).map((c) => values(c.label).at(-1)!);
    results.forEach((a, i) => results.slice(i + 1).forEach((b) => expect(same(a, b)).toBe(false)));
  });

  it("has full pools, matching forms and evenly spread keys", () => {
    const of = (pool: Item["pool"]) => pack.items.filter((i) => i.pool === pool);
    expect((["practice", "check", "retention", "placement", "public"] as const).map((p) => of(p).length)).toEqual([8, 15, 3, 6, 5]);
    expect(new Set(pack.items.map((i) => i.family)).size).toBe(pack.items.length);
    expect(new Set(pack.items.map((i) => i.prompt)).size).toBe(pack.items.length);
    const shape = (form: string) => of("check").filter((i) => i.form === form).map((i) => `${i.family.match(/:([a-z]+)-/)![1]} ${i.responseType} ${i.band} ${i.hints.length}`);
    expect(shape("B")).toEqual(shape("A"));
    expect(shape("C")).toEqual(shape("A"));
    const spots = ["a", "b", "c", "d"].map((id) => pack.items.filter((i) => i.choices && i.answer === id).length);
    expect(Math.max(...spots) - Math.min(...spots)).toBeLessThanOrEqual(1);
  });

  it("passes release validation together with the other two packs and stub prerequisites", () => {
    const packs = [percentOfPack, unitRateFractionsPack, pack];
    const stubs: Skill[] = [...new Set(packs.flatMap((p) => p.skill.prerequisites))].map((id) => ({ ...pack.skill, id, prerequisites: [] }));
    const mini: CurriculumRelease = {
      id: "mini", title: "Mini", publishedAt: "2026-01-01T00:00:00.000Z", framework: "CCSS", skills: [...stubs, ...packs.map((p) => p.skill)],
      items: [...packs.flatMap((p) => p.items), ...stubs.flatMap((s) => pack.items.map((i) => ({ ...i, id: `${s.id}~${i.id}`, skillId: s.id })))],
      misconceptionLabels: Object.assign({}, ...packs.map((p) => p.misconceptionLabels)),
    };
    expect(validateRelease(mini).filter((r) => !r.passed)).toEqual([]);
    const codes = packs.flatMap((p) => Object.keys(p.misconceptionLabels));
    expect(new Set(codes).size, "one label per code across packs").toBe(codes.length);
  });
});
