import { describe, expect, it } from "vitest";
import type { Item } from "@/domain/curriculum";
import { validateRelease } from "@/domain/rules/publish";
import { fracAsDivisionPack } from "@/server/curriculum/frac-as-division";
import { fracDivideFracPack as pack } from "@/server/curriculum/frac-divide-frac";
import { fracDivideUnitPack } from "@/server/curriculum/frac-divide-unit";
import { release } from "@/server/curriculum/release";

/* Keys are re-derived from the text a student reads. Division is done by rewriting over a common denominator, not by flipping. */
type Q = [number, number];
type Expected = { value: Q } | { pick: (label: string) => boolean };
const eq = (a: Q, b: Q) => a[0] * b[1] === b[0] * a[1];
const times = (a: Q, b: Q): Q => [a[0] * b[0], a[1] * b[1]];
const parse = (text: string): Q => {
  const [n, d = 1] = text.split("/").map(Number);
  return [n, d];
};
const tokens = (text: string) => text.match(/\d+(\/\d+)?/g) ?? [];
/** Same-size parts: a = x/m and b = y/m, so a ÷ b = x ÷ y. */
function divide(a: Q, b: Q): Q {
  const m = a[1] * b[1];
  return [(a[0] * m) / a[1], (b[0] * m) / b[1]];
}
function countGroups(total: Q, size: Q): Q {
  const piece = size[0] * total[1];
  let left = total[0] * size[1];
  let count = 0;
  for (; left >= piece; left -= piece) count++;
  expect(left).toBe(0);
  return [count, 1];
}
/** The amount x for which `share` of x is `amount`; the candidate is confirmed by multiplying back. */
function wholeFrom(amount: Q, share: Q): Q {
  const onePart: Q = [amount[0], amount[1] * share[0]];
  const whole: Q = [onePart[0] * share[1], onePart[1]];
  expect(eq(times(whole, share), amount)).toBe(true);
  return whole;
}
function evaluate(text: string): Q {
  const [left, op, right] = text.split(" ");
  expect(["÷", "×"]).toContain(op);
  return (op === "÷" ? divide : times)(parse(left), parse(right));
}
function storyValue(label: string): Q {
  const [a, b] = tokens(label).map(parse);
  if (/ hold .+ each\. How many .+ filled\?$/.test(label)) return countGroups(a, b);
  if (/ that holds .+ What fraction of the .+ is filled\?$/.test(label)) return divide(a, b);
  if (/ of the .+ is used\. .+ is used\?$/.test(label)) return times(a, b);
  if (/ is used\. .+ is left\?$/.test(label)) return [a[0] * b[1] - b[0] * a[1], a[1] * b[1]];
  throw new Error(`Unknown story: ${label}`);
}

const F = String.raw`(\d+\/\d+)`;
const RULES: [RegExp, (m: RegExpMatchArray) => Expected][] = [
  [new RegExp(String.raw`^A?[^.\d]*${F}[^.\d]*\. [^.\d]+${F}[^.]*\. How many `), (m) => ({ value: countGroups(parse(m[1]), parse(m[2])) })],
  [new RegExp(`^A bucket holds ${F} gallon .+ has ${F} gallon .+ What fraction of the bucket`), (m) => ({ value: divide(parse(m[2]), parse(m[1])) })],
  [new RegExp(`^A trail is ${F} mile long\\. .+ walked ${F} mile .+ What fraction of the trail`), (m) => ({ value: divide(parse(m[2]), parse(m[1])) })],
  [new RegExp(`^A recipe needs ${F} cup .+ has only ${F} cup .+ What fraction of the milk`), (m) => ({ value: divide(parse(m[2]), parse(m[1])) })],
  [new RegExp(`^${F} .+ (?:fills|covers) ${F} of a .+ (?:fills|covers) the whole `), (m) => ({ value: wholeFrom(parse(m[1]), parse(m[2])) })],
  [new RegExp(`^Eli has run ${F} mile, which is ${F} of a race\\. How long is the whole race`), (m) => ({ value: wholeFrom(parse(m[1]), parse(m[2])) })],
  [new RegExp(`^A rectangular .+ area of ${F} square .+ One side is ${F} .+ side next to it`), (m) => ({ value: wholeFrom(parse(m[1]), parse(m[2])) })],
  [new RegExp(`^${F} = ${F} and ${F} = ${F}\\. Use this to find ${F} ÷ ${F}\\.`), (m) => {
    expect([eq(parse(m[1]), parse(m[2])), eq(parse(m[3]), parse(m[4])), m[5] === m[1], m[6] === m[3]]).toEqual([true, true, true, true]);
    return { value: divide(parse(m[5]), parse(m[6])) };
  }],
  [/^Which expression has the same value as (.+)\?$/, (m) => ({ pick: (label) => eq(evaluate(label), evaluate(m[1])) })],
  [/^Which question can you answer with (.+)\?$/, (m) => ({ pick: (label) => eq(storyValue(label), evaluate(m[1])) })],
  [/^\w+ wants to find (.+) and writes (.+)\. What should \w+ change, if anything\?$/, (m) => {
    const right = eq(evaluate(m[1]), evaluate(m[2]));
    if (right) {
      const [first, second] = m[1].split(" ÷ ");
      return { pick: (label) => label === `Nothing. ${first} should stay and ${second} should be flipped.` };
    }
    return { pick: (label) => label.includes("to get ") && eq(evaluate(label.split("to get ")[1].replace(/\.$/, "")), evaluate(m[1])) };
  }],
  [new RegExp(`^Is ${F} ÷ ${F} less than 1, equal to 1 or greater than 1\\?$`), (m) => {
    const [n, d] = divide(parse(m[1]), parse(m[2]));
    return {
      pick: (label) => {
        const reason = label.match(new RegExp(`because ${F} is greater than ${F}$`));
        return label.startsWith(n > d ? "Greater than 1" : n < d ? "Less than 1" : "Equal to 1") && reason !== null
          && parse(reason[1])[0] / parse(reason[1])[1] > parse(reason[2])[0] / parse(reason[2])[1];
      },
    };
  }],
];

const normal = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();
const { items, skill } = pack;

describe("frac-divide-frac pack", () => {
  it("passes every publish check together with the other two division packs", () => {
    const packs = [fracAsDivisionPack, fracDivideUnitPack, pack];
    const have = new Set(packs.map((p) => p.skill.id));
    const missing = [...new Set(packs.flatMap((p) => p.skill.prerequisites))].filter((id) => !have.has(id));
    expect(missing).toEqual(["frac-represent", "frac-times-whole", "frac-times-frac"]);
    const stubs = missing.map((id) => ({
      skill: { ...skill, id, order: 1, prerequisites: [] },
      items: items.map((i) => ({ ...i, id: `${id}-${i.id}`, skillId: id })),
    }));
    const all = [...stubs, ...packs];
    const results = validateRelease({ ...release, skills: all.map((p) => p.skill), items: all.flatMap((p) => p.items) });
    expect(results.filter((r) => !r.passed)).toEqual([]);
  });

  it("uses one label for a misconception code that several packs share", () => {
    const seen = new Map<string, string>(Object.entries(release.misconceptionLabels));
    for (const { misconceptionLabels } of [fracAsDivisionPack, fracDivideUnitPack, pack]) {
      for (const [code, label] of Object.entries(misconceptionLabels)) {
        expect(seen.get(code) ?? label, code).toBe(label);
        seen.set(code, label);
      }
    }
  });

  it("has the promised pools, parallel forms and no repeated family, prompt or division", () => {
    const count = (pool: Item["pool"]) => items.filter((i) => i.pool === pool).length;
    expect([count("practice"), count("check"), count("retention"), count("placement"), count("public")]).toEqual([8, 15, 3, 6, 5]);
    expect(new Set(items.map((i) => i.family)).size).toBe(items.length);
    expect(new Set(items.map((i) => i.prompt)).size).toBe(items.length);
    const numbers = items.map((i) => i.family.replace(/^.*?:[a-z-]+/, ""));
    expect(numbers.filter((n, i) => numbers.indexOf(n) !== i)).toEqual([]);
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
      expect(new Set(item.choices!.map((c) => normal(c.label))).size).toBe(4);
      if (item.prompt.startsWith("Which")) {
        const values = item.choices!.map((c) => (item.prompt.startsWith("Which expression") ? evaluate(c.label) : storyValue(c.label)));
        values.forEach((a, i) => values.slice(i + 1).forEach((b) => expect(eq(a, b), item.prompt).toBe(false)));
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
