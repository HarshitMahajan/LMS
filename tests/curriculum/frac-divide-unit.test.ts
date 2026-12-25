import { describe, expect, it } from "vitest";
import type { Item } from "@/domain/curriculum";
import { validateRelease } from "@/domain/rules/publish";
import { fracDivideUnitPack as pack } from "@/server/curriculum/frac-divide-unit";
import { release } from "@/server/curriculum/release";

/* Keys are re-derived from the text a student reads. Division is done by rewriting over a common denominator, not by flipping. */
type Q = [number, number];
type Expected = { value: Q } | { pick: (label: string) => boolean };
const eq = (a: Q, b: Q) => a[0] * b[1] === b[0] * a[1];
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
/** How many times `size` can be taken from `total`, by repeated subtraction. Fails if anything is left over. */
function countGroups(total: Q, size: Q): Q {
  const piece = size[0] * total[1];
  let left = total[0] * size[1];
  let count = 0;
  for (; left >= piece; left -= piece) count++;
  expect(left).toBe(0);
  return [count, 1];
}
function evaluate(text: string): Q {
  const [left, op, right] = text.split(" ");
  const [a, b] = [parse(left), parse(right)];
  if (op === "÷") return divide(a, b);
  expect(op).toBe("×");
  return [a[0] * b[0], a[1] * b[1]];
}
function storyValue(label: string): Q {
  const [a, b] = tokens(label).map(parse);
  if (/ are put into .+ hold .+ How many .+ filled\?$/.test(label)) return countGroups(a, b);
  if (/ split equally among /.test(label)) return divide(a, b);
  if (/ each get .+ in all\?$/.test(label)) return [a[0] * b[0], a[1] * b[1]];
  if (/^There are .+ is used\. .+ left\?$/.test(label)) return [a[0] * b[1] - b[0] * a[1], a[1] * b[1]];
  throw new Error(`Unknown story: ${label}`);
}

const RULES: [RegExp, (m: RegExpMatchArray, item: Item) => Expected][] = [
  [/^What is (\d+) ÷ (1\/\d+)\?$/, (m) => ({ value: countGroups(parse(m[1]), parse(m[2])) })],
  [/^What is (1\/\d+) ÷ (\d+)\? Write/, (m) => ({ value: divide(parse(m[1]), parse(m[2])) })],
  [/^There is (1\/\d+) of .+ left\. (\d+) .+ share it equally\. What fraction of the whole /, (m) => ({ value: divide(parse(m[1]), parse(m[2])) })],
  [/^A [^.\d]+ (\d+) [^.\d]+\. [^.\d]+ (1\/\d+) [^.]+\. How many /, (m) => ({ value: countGroups(parse(m[1]), parse(m[2])) })],
  [/^A [^.\d]+ (\d+) [^.]+\. (\d+) [^.]+\. The rest .*?(1\/\d+)[^.]*\. How many /, (m) => ({ value: countGroups([+m[1] - +m[2], 1], parse(m[3])) })],
  [/^Which expression has the same value as (.+)\?$/, (m) => ({ pick: (label) => eq(evaluate(label), evaluate(m[1])) })],
  [/^Which question can you answer with (.+)\?$/, (m) => ({ pick: (label) => eq(storyValue(label), evaluate(m[1])) })],
  [/^Is (\d+) ÷ (1\/\d+) greater than/, (m) => {
    const [count] = countGroups(parse(m[1]), parse(m[2]));
    const word = count > +m[1] ? "Greater" : count < +m[1] ? "Less" : "Equal";
    return { pick: (label) => label.startsWith(word) };
  }],
  [/^\w+ says that (.+?) = (\d+(?:\/\d+)?)(?:, because .+)?\. Which reply is correct\?$/, (m) => {
    const truth = evaluate(m[1]);
    const word = eq(truth, parse(m[2])) ? "is right" : "is wrong";
    return { pick: (label) => label.includes(word) && eq(parse(label.match(/(?:= |answer is |part is |parts is )(\d+(?:\/\d+)?)(?:\.$|, which)/)![1]), truth) };
  }],
  [/^\w+ finds that (1\/\d+) ÷ (\d+) = (1\/\d+)\. .+ Which equation shows this check\?$/, (m) => {
    expect(eq(divide(parse(m[1]), parse(m[2])), parse(m[3]))).toBe(true);
    return {
      pick: (label) => {
        const [product, result] = label.split(" = ");
        expect(eq(evaluate(product), parse(result))).toBe(true);
        return product === `${m[3]} × ${m[2]}` && result === m[1];
      },
    };
  }],
];

const normal = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();
const { items, skill } = pack;

describe("frac-divide-unit pack", () => {
  it("passes every publish check, with missing prerequisites stubbed", () => {
    const stub = (id: string) => ({
      skill: { ...skill, id, order: 1, prerequisites: [] },
      items: items.map((i) => ({ ...i, id: `${id}-${i.id}`, skillId: id })),
    });
    const stubs = skill.prerequisites.map(stub);
    const results = validateRelease({ ...release, skills: [...stubs.map((s) => s.skill), skill], items: [...stubs.flatMap((s) => s.items), ...items] });
    expect(results.filter((r) => !r.passed)).toEqual([]);
  });

  it("has the promised pools, parallel forms and no repeated family or prompt", () => {
    const count = (pool: Item["pool"]) => items.filter((i) => i.pool === pool).length;
    expect([count("practice"), count("check"), count("retention"), count("placement"), count("public")]).toEqual([8, 15, 3, 6, 5]);
    expect(new Set(items.map((i) => i.family)).size).toBe(items.length);
    expect(new Set(items.map((i) => i.prompt)).size).toBe(items.length);
    const templates = (form: string) => items.filter((i) => i.form === form).map((i) => i.family.replace(/-\d.*$/, ""));
    expect(new Set(templates("A")).size).toBeGreaterThanOrEqual(4);
    expect(templates("B")).toEqual(templates("A"));
    expect(templates("C")).toEqual(templates("A"));
  });

  it("never asks the same division twice", () => {
    const divisions = items.map((i) => {
      const direct = i.prompt.match(/\d+(?:\/\d+)? ÷ \d+(?:\/\d+)?/);
      if (direct) return direct[0];
      const numbers = tokens(i.prompt);
      return numbers.length === 3 ? `${+numbers[0] - +numbers[1]} ÷ ${numbers[2]}` : numbers.join(" ÷ ");
    });
    expect(divisions.filter((d, i) => divisions.indexOf(d) !== i)).toEqual([]);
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
    const expected = matches[0][1](item.prompt.match(matches[0][0])!, item);
    const help = [...item.hints, item.alternateExample!];
    expect(item.hints.length).toBeGreaterThanOrEqual(2);
    if ("pick" in expected) {
      expect(item.choices!.filter((c) => expected.pick(c.label)).map((c) => c.id), item.prompt).toEqual([item.answer]);
      expect(new Set(item.choices!.map((c) => normal(c.label))).size).toBe(4);
      if (item.prompt.startsWith("Which expression") || item.prompt.startsWith("Which question")) {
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
