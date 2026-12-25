import { describe, expect, it } from "vitest";
import type { CurriculumRelease, Item, Skill } from "@/domain/curriculum";
import { misconceptionFor } from "@/domain/rules/answers";
import { validateRelease } from "@/domain/rules/publish";
import { fracAddLikePack as pack } from "@/server/curriculum/frac-add-like";
import { release } from "@/server/curriculum/release";

/* Keys are worked out from the words a student reads, using general cross-multiplied fraction arithmetic that never assumes equal denominators. */
type Q = [number, number];
type Expected = { value: Q } | { pick: (label: string) => boolean };
type Rule = [RegExp, (m: RegExpMatchArray, item: Item) => Expected];
const ORDINAL: Record<string, number> = { fifths: 5, sixths: 6, eighths: 8, tenths: 10, twelfths: 12 };

const parse = (text: string): Q => {
  const [a, b = 1] = text.split("/").map(Number);
  return [a, b];
};
const plus = (a: Q, b: Q): Q => [a[0] * b[1] + b[0] * a[1], a[1] * b[1]];
const minus = (a: Q, b: Q): Q => plus(a, [-b[0], b[1]]);
const same = (a: Q, b: Q) => a[0] * b[1] === b[0] * a[1];
const sum = (text: string): Q => text.split(" + ").map(parse).reduce(plus);
const inPrompt = (item: Item) => (item.prompt.match(/\d+\/\d+/g) ?? []).map(parse);

const RULES: Rule[] = [
  [/^Add: (\d+\/\d+) \+ (\d+\/\d+)$/, (m) => ({ value: plus(parse(m[1]), parse(m[2])) })],
  [/^Subtract: (\d+\/\d+) − (\d+\/\d+)$/, (m) => ({ value: minus(parse(m[1]), parse(m[2])) })],
  [/^Fill in the missing number: (\d+\/\d+) \+ \?\/(\d+) = (\d+\/\d+)$/, (m) => {
    const [top, bottom] = minus(parse(m[3]), parse(m[1]));
    return { value: [top * Number(m[2]), bottom] };
  }],
  [/\baltogether\?$/, (_, item) => {
    const [a, b, ...rest] = inPrompt(item);
    expect(rest).toEqual([]);
    return { value: plus(a, b) };
  }],
  [/^(?!Jo |A rain|Ana |Dana |A crew ).+(are left\?|is the rope now\?|outside the board\?|left to run\?)$/, (_, item) => {
    const [a, b, ...rest] = inPrompt(item);
    expect(rest).toEqual([]);
    return { value: minus(a, b) };
  }],
  [/What fraction of .+ (is left\?|is left to do\?|is left to hike\?|is not painted\?|is not swept\?)$/, (_, item) => {
    const [a, b, ...rest] = inPrompt(item);
    expect(rest).toEqual([]);
    return { value: minus(minus([1, 1], a), b) };
  }],
  [/^\w+ says (\d+\/\d+) \+ (\d+\/\d+) = (\d+\/\d+)\. Which statement is true\?$/, (m) => {
    const truth = plus(parse(m[1]), parse(m[2]));
    const right = same(truth, parse(m[3]));
    return { pick: (label) => {
      if (label === `The answer ${m[3]} is correct`) return right;
      const claim = label.match(/^The parts are still (\w+), so the bottom number should stay (\d+)$/);
      const top = parse(m[1])[0] + parse(m[2])[0];
      return claim !== null && ORDINAL[claim[1]] === Number(claim[2]) && same([top, Number(claim[2])], truth);
    } };
  }],
  [/^Which sum equals (\d+\/\d+)\?$/, (m) => ({ pick: (label) => same(sum(label), parse(m[1])) })],
  [/^Which statement about (\d+\/\d+ \+ \d+\/\d+) is true\?$/, (m) => {
    const [top, bottom] = sum(m[1]);
    const size = top > bottom ? "greater than" : top < bottom ? "less than" : "exactly";
    return { pick: (label) => label.startsWith(`The sum is ${size} 1`) };
  }],
];

const items = pack.items;
const pool = (name: Item["pool"]) => items.filter((i) => i.pool === name);

describe("frac-add-like pack", () => {
  it("passes the publish checks as a mini release with its prerequisite stubbed", () => {
    const stub: Skill = { ...pack.skill, id: "frac-represent", prerequisites: [], standard: "CCSS 3.NF.A.1" };
    const stubItems = items.map((i) => ({ ...i, id: `stub-${i.id}`, skillId: stub.id, family: `stub-${i.family}` }));
    const mini: CurriculumRelease = { ...release, id: "mini", skills: [stub, pack.skill], items: [...stubItems, ...items], misconceptionLabels: pack.misconceptionLabels };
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

  it("never joins the same two amounts twice, so one item cannot give away another", () => {
    const pairs = items.filter((i) => !/^(Subtract|A rope|A carton|Ben|A pitcher|A nail|A path)/.test(i.prompt)).map((i) => {
      const right = i.choices?.find((c) => c.id === i.answer)?.label ?? "";
      const [a, b] = i.prompt.startsWith("Which sum") ? right.split(" + ").map(parse) : inPrompt(i);
      const second = i.prompt.startsWith("Fill in") ? b[0] - a[0] : b[0];
      return `${[a[0], second].sort((x, y) => x - y).join("+")}/${a[1]}`;
    });
    expect(pairs).toHaveLength(28);
    expect(new Set(pairs).size).toBe(pairs.length);
  });

  it("labels every misconception code", () => {
    const labels = { ...release.misconceptionLabels, ...pack.misconceptionLabels };
    for (const item of items) for (const code of Object.values(item.misconceptions ?? {})) expect(labels[code], code).toBeTruthy();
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
      const labels = item.choices!.map((c) => c.label);
      expect(item.choices!.filter((c) => expected.pick(c.label)).map((c) => c.id), item.prompt).toEqual([item.answer]);
      expect(new Set(labels.map((l) => l.toLowerCase())).size).toBe(4);
      if (item.prompt.startsWith("Which sum")) {
        const values = labels.map(sum);
        values.forEach((a, i) => values.slice(i + 1).forEach((b) => expect(same(a, b), labels.join(", ")).toBe(false)));
      }
      expect(Object.keys(item.misconceptions!).sort()).toEqual(item.choices!.map((c) => c.id).filter((id) => id !== item.answer).sort());
      const right = item.choices!.find((c) => c.id === item.answer)!.label;
      for (const text of help) expect(text.toLowerCase()).not.toContain(right.toLowerCase());
      return;
    }
    expect(expected.value[0] * expected.value[1]).toBeGreaterThan(0);
    expect(same(parse(item.answer), expected.value), `${item.prompt} -> ${item.answer}`).toBe(true);
    // The answer box shows 3/4 as its format sample.
    if (item.responseType === "fraction") expect(same(expected.value, [3, 4])).toBe(false);
    expect(item.answer).toMatch(item.responseType === "fraction" ? /^\d+\/\d+$/ : /^\d+$/);
    expect(Object.keys(item.misconceptions!).length).toBeGreaterThanOrEqual(2);
    for (const slip of Object.keys(item.misconceptions!)) expect(misconceptionFor(item, slip), slip).toBeTruthy();
    for (const text of help) {
      if (item.responseType === "fraction") for (const f of text.match(/\d+\/\d+/g) ?? []) expect(same(parse(f), expected.value), text).toBe(false);
      else expect(text.match(/\d+/g) ?? [], text).not.toContain(item.answer);
    }
  });
});
