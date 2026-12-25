import { describe, expect, it } from "vitest";
import type { CurriculumRelease, Item, Skill } from "@/domain/curriculum";
import { isCorrect, misconceptionFor } from "@/domain/rules/answers";
import { validateRelease } from "@/domain/rules/publish";
import { release } from "@/server/curriculum/release";
import { unitRateFractionsPack as pack } from "@/server/curriculum/unit-rate-fractions";

/*
 * The templates multiply by a reciprocal. These rules read the prompt and rewrite both quantities in pieces of one
 * common size, so the rate is a quotient of two whole numbers.
 */
type Q = [number, number];
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
const same = (a: Q, b: Q) => a[0] * b[1] === b[0] * a[1];
const quantities = (text: string): Q[] =>
  [...text.matchAll(/(\d+) (\d+)\/(\d+)|(\d+)\/(\d+)|\d+/g)].map((m) =>
    m[1] ? [Number(m[1]) * Number(m[3]) + Number(m[2]), Number(m[3])] : m[4] ? [Number(m[4]), Number(m[5])] : [Number(m[0]), 1]);
const perOne = (amount: Q, per: Q): Q => {
  const size = (amount[1] * per[1]) / gcd(amount[1], per[1]);
  return [amount[0] * (size / amount[1]), per[0] * (size / per[1])];
};
type Expected = { value: Q } | { pick: (label: string) => boolean; value?: Q };
type Rule = [RegExp, (q: Q[], prompt: string) => Expected];

const RULES: Rule[] = [
  [/^(?!.* mixes ).* in .+ (hours?|minute|day)[ .].+(per (hour|minute|day)|speed in miles per hour)\?( Write your answer as a fraction, not a mixed number\.)?$/, ([amount, per], prompt) => {
    if (/Which expression/.test(prompt)) {
      return { pick: (label) => label.includes("÷") && same(quantities(label)[0], amount) && same(quantities(label)[1], per) };
    }
    if (/Without finding/.test(prompt)) {
      const rate = perOne(amount, per);
      const sign = Math.sign(rate[0] * amount[1] - amount[0] * rate[1]);
      const unit = prompt.match(/per (\w+)\?$/)![1];
      // The reason must be true too: only the comparison with 1 whole unit explains the direction.
      return { value: rate, pick: (label) => label.startsWith(sign > 0 ? "It is more" : sign < 0 ? "It is less" : "It is exactly") && label.includes(`because 1 ${unit} is`) };
    }
    return { value: perOne(amount, per) };
  }],
  [/ cup of sugar for .+ per pound of berries\?/, ([amount, per]) => ({ value: perOne(amount, per) })],
  [/ mixes .+ how many cups of (.+) go with 1 cup of (.+)\? Write/, (_, prompt) => {
    const m = prompt.match(/mixes (\S+) cup of (.+) with (\S+) cup of (.+)\. To .+ how many cups of (.+) go with 1 cup of (.+)\?/)!;
    const amounts: Record<string, Q> = { [m[2]]: quantities(m[1])[0], [m[4]]: quantities(m[3])[0] };
    return { value: perOne(amounts[m[5]], amounts[m[6]]) };
  }],
  [/ (Which mower cuts more grass in 1 hour|Which pump is faster|Who (runs|rides|reads) faster)\?$/, (_, prompt) => {
    const all = [...prompt.matchAll(/([A-Z][\w ]*?) (?:runs|rides|reads|fills|cuts) (\d+\/\d+) \w+ in (\d+\/\d+) hour\./g)];
    expect(all).toHaveLength(2);
    const [r1, r2] = all.map((m) => perOne(quantities(m[2])[0], quantities(m[3])[0]));
    const gap = r1[0] * r2[1] - r2[0] * r1[1];
    return { pick: (label) => label === (gap > 0 ? all[0][1] : gap < 0 ? all[1][1] : "They are the same") };
  }],
  [/ says the rate, in .+ Is \w+ right\?$/, ([amount, per, claim]) => {
    const value = perOne(amount, per);
    return { value, pick: (label) => same(quantities(label).at(-1)!, value) && label.startsWith(same(value, claim) ? "Yes" : "No") };
  }],
];

const solve = (item: Item): Expected => {
  const matches = RULES.filter(([pattern]) => pattern.test(item.prompt));
  expect(matches, item.prompt).toHaveLength(1);
  return matches[0][1](quantities(item.prompt), item.prompt);
};
const items = pack.items.map((item) => [item.id, item] as const);

describe("unit-rate-fractions", () => {
  it.each(items)("%s has the key a reader would compute", (_, item) => {
    const expected = solve(item);
    if ("pick" in expected) expect(item.choices!.filter((c) => expected.pick(c.label)).map((c) => c.id), item.prompt).toEqual([item.answer]);
    else {
      expect(same(quantities(item.answer)[0], expected.value), `${item.prompt} -> ${item.answer}`).toBe(true);
      expect(item.answer).toMatch(item.responseType === "whole_number" ? /^\d+$/ : /^\d+\/\d+$/);
    }
  });

  it.each(items)("%s keeps the answer out of its hints and example", (_, item) => {
    const help = [...item.hints, item.alternateExample!];
    const { value } = solve(item);
    if (value) for (const text of help) expect(quantities(text).some((q) => same(q, value)), text).toBe(false);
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
    const results = item.choices.filter((c) => c.label.includes(" = ")).map((c) => quantities(c.label).at(-1)!);
    results.forEach((a, i) => results.slice(i + 1).forEach((b) => expect(same(a, b)).toBe(false)));
  });

  it("has full pools, matching forms and evenly spread keys", () => {
    const of = (pool: Item["pool"]) => pack.items.filter((i) => i.pool === pool);
    expect((["practice", "check", "retention", "placement", "public"] as const).map((p) => of(p).length)).toEqual([8, 15, 3, 6, 5]);
    expect(new Set(pack.items.map((i) => i.family)).size).toBe(pack.items.length);
    expect(new Set(pack.items.map((i) => i.prompt)).size).toBe(pack.items.length);
    const shape = (form: string) => of("check").filter((i) => i.form === form)
      .map((i) => `${i.family.match(/:(fraction-rate|whole-rate|mixed-rate|compare|multiply-error)-/)?.[1]} ${i.responseType} ${i.band} ${i.hints.length}`);
    expect(shape("A").join()).not.toContain("undefined");
    expect(shape("B")).toEqual(shape("A"));
    expect(shape("C")).toEqual(shape("A"));
    for (const size of [3, 4]) {
      const spots = ["a", "b", "c", "d"].slice(0, size).map((id) => pack.items.filter((i) => i.choices?.length === size && i.answer === id).length);
      expect(Math.max(...spots) - Math.min(...spots), String(spots)).toBeLessThanOrEqual(1);
    }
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
