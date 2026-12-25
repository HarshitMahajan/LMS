import { describe, expect, it } from "vitest";
import type { Item } from "@/domain/curriculum";
import { validateRelease } from "@/domain/rules/publish";
import { publicSets } from "@/server/curriculum/public";
import { release } from "@/server/curriculum/release";

/*
 * Keys are re-derived here from the text a student actually reads, without using the authoring templates.
 * Every item must match exactly one rule, so a new prompt shape cannot slip through unverified.
 */
type Q = [number, number];
const q = (n: number, d = 1): Q => [n, d];
const eq = (a: Q, b: Q) => a[0] * b[1] === b[0] * a[1];
const gt = (a: Q, b: Q) => a[0] * b[1] > b[0] * a[1];
const fraction = (text: string): Q => {
  const [n, d = 1] = text.split("/").map(Number);
  return [n, d];
};
const fractionsIn = (text: string) => (text.match(/\d+\/\d+/g) ?? []).map(fraction);
const rowsIn = (text: string) => [...text.matchAll(/x = (\d+), y = (\d+)/g)].map((m) => [Number(m[1]), Number(m[2])] as const);
const proportional = (rows: (readonly [number, number])[]) => rows.every(([x, y]) => y * rows[0][0] === rows[0][1] * x);

/** Either the value the key must equal, or a predicate that must hold for exactly the keyed choice. */
type Expected = { value: Q } | { pick: (label: string) => boolean };
type Rule = [RegExp, (m: RegExpMatchArray, item: Item) => Expected];
const n = Number;

const RULES: Rule[] = [
  [/^Fill in the missing numerator: (\d+)\/(\d+) = \?\/(\d+)$/, (m) => ({ value: q(n(m[1]) * n(m[3]), n(m[2])) })],
  [/^Fill in the missing denominator: (\d+)\/(\d+) = (\d+)\/\?$/, (m) => ({ value: q(n(m[2]) * n(m[3]), n(m[1])) })],
  [/^Which fraction is equivalent to (\d+\/\d+)\?$/, (m) => ({ pick: (label) => eq(fraction(label), fraction(m[1])) })],
  [/cut into (\d+) equal parts and (\d+) of them .*cut into (\d+) equal parts/, (m) => ({ value: q(n(m[2]) * n(m[3]), n(m[1])) })],
  [/^(\d+) of the (\d+) .+ Write the fraction/, (m) => ({ value: q(n(m[1]), n(m[2])) })],
  [/^Which is greater: (\d+\/\d+) or (\d+\/\d+)\?$/, (m) => ({
    pick: (label) => label.includes("/") && eq(fraction(label), gt(fraction(m[1]), fraction(m[2])) ? fraction(m[1]) : fraction(m[2])),
  })],
  [/^Choose the symbol that makes this true: (\d+\/\d+) __ (\d+\/\d+)$/, (m) => ({
    pick: (label) => label === (gt(fraction(m[1]), fraction(m[2])) ? ">" : eq(fraction(m[1]), fraction(m[2])) ? "=" : "<"),
  })],
  [/comparing (\d+)\/(\d+) and \d+\/\d+ using the denominator (\d+)/, (m) => ({ value: q(n(m[1]) * n(m[3]), n(m[2])) })],
  [/^Which of these fractions is the greatest: (.+)\?$/, (m) => ({ pick: (label) => fractionsIn(m[1]).every((f) => !gt(f, fraction(label))) })],
  [/^Write the greater of these two fractions/, (_, item) => {
    const [a, b] = fractionsIn(item.prompt);
    return { value: gt(a, b) ? a : b };
  }],
  [/has (\d+) (.+) and (\d+) (.+)\. Which ratio compares \4 to \2\?$/, (m) => ({ pick: (label) => label === `${m[3]}:${m[1]}` })],
  [/has (\d+) .+ and (\d+) .+\. Write the ratio of .+ to .+ as a fraction\.$/, (m, item) =>
    item.prompt.includes("nothing else") ? { value: q(n(m[1]), n(m[1]) + n(m[2])) } : { value: q(n(m[1]), n(m[2])) }],
  [/has (\d+) .+ and (\d+) .+, and nothing else\. In the ratio/, (m) => ({ value: q(n(m[1]) + n(m[2])) })],
  [/mixes (\d+) .+ of .+ with (\d+) .+ of .+\. If it uses (\d+) /, (m) => ({ value: q(n(m[2]) * n(m[3]), n(m[1])) })],
  [/uses (\d+) .+ for every (\d+) .+ smaller batch with (\d+) /, (m) => ({ value: q(n(m[1]) * n(m[3]), n(m[2])) })],
  [/^Which ratio is equivalent to (\d+):(\d+)\?$/, (m) => ({
    pick: (label) => eq(q(...(label.split(":").map(Number) as Q)), q(n(m[1]), n(m[2]))),
  })],
  [/table keeps one ratio\. Row 1: (\d+) .+, (\d+) .+\. Row 2: (\d+) .+, \? /, (m) => ({ value: q(n(m[2]) * n(m[3]), n(m[1])) })],
  [/^(\d+) .+ cost \$(\d+) in total/, (m) => ({ value: q(n(m[2]), n(m[1])) })],
  [/covers (\d+) .+ in (\d+) .+ at a steady pace/, (m) => ({ value: q(n(m[1]), n(m[2])) })],
  [/^(\d+) .+ of .+ are shared equally to make (\d+) /, (m) => ({ value: q(n(m[1]), n(m[2])) })],
  [/gets through (\d+) .+ in (\d+) minutes\. .+ in (\d+) minutes\?$/, (m) => ({ value: q(n(m[1]) * n(m[3]), n(m[2])) })],
  [/two ways: (\d+) for \$(\d+) or (\d+) for \$(\d+)\./, (m) => {
    const first = q(n(m[2]), n(m[1]));
    const second = q(n(m[4]), n(m[3]));
    const winner = gt(first, second) ? `${m[3]} for $${m[4]}` : `${m[1]} for $${m[2]}`;
    return { pick: (label) => !eq(first, second) && label === winner };
  }],
  [/^A table lists these rows: .+ Is y proportional to x\?$/, (_, item) => ({
    pick: (label) => label.startsWith(proportional(rowsIn(item.prompt)) ? "Yes, y ÷ x" : "No,"),
  })],
  [/^This table is proportional: /, (_, item) => {
    const rows = rowsIn(item.prompt);
    expect(proportional(rows)).toBe(true);
    return { value: q(rows[0][1], rows[0][0]) };
  }],
  [/^The relationship is proportional: .+ When x = (\d+), what is y\?$/, (m, item) => {
    const rows = rowsIn(item.prompt);
    expect(proportional(rows)).toBe(true);
    return { value: q(rows[0][1] * n(m[1]), rows[0][0]) };
  }],
  [/^Three .+ In each table, .+ Which table shows y proportional to x\?$/, () => ({ pick: (label) => proportional(rowsIn(label)) })],
];

describe("curriculum release", () => {
  it("passes every publish check", () => {
    expect(validateRelease(release).filter((r) => !r.passed)).toEqual([]);
  });

  it("has 24 skills in an order that puts every prerequisite first", () => {
    expect(release.skills).toHaveLength(24);
    const order = new Map(release.skills.map((s) => [s.id, s.order]));
    for (const skill of release.skills) for (const pre of skill.prerequisites) expect(order.get(pre), `${skill.id} needs ${pre}`).toBeLessThan(skill.order);
    expect(new Set(publicSets().map((s) => s.slug)).size).toBe(24);
    expect(publicSets().map((s) => s.slug)).toContain("ratio-scale");
  });

  it("has the promised pool sizes, mixed response types and no repeated family or prompt", () => {
    for (const skill of release.skills) {
      const mine = release.items.filter((i) => i.skillId === skill.id);
      const count = (pool: Item["pool"]) => mine.filter((i) => i.pool === pool).length;
      expect([count("practice"), count("check"), count("retention"), count("placement"), count("public")]).toEqual([8, 15, 3, 6, 5]);
      expect(new Set(mine.map((i) => i.family)).size).toBe(mine.length);
    }
    const prompts = release.items.map((i) => i.prompt);
    expect(new Set(prompts).size).toBe(prompts.length);
    expect(new Set(release.items.map((i) => i.responseType))).toEqual(new Set(["multiple_choice", "whole_number", "fraction"]));
  });

  // The 18 later skills recompute their answers in tests/curriculum.
  const solvable = new Set(["frac-equivalent", "frac-compare", "ratio-describe", "ratio-scale", "unit-rate", "proportional-table"]);
  it.each(release.items.filter((i) => solvable.has(i.skillId)).map((item) => [item.id, item] as const))("%s has a correct key", (_, item) => {
    const matches = RULES.filter(([pattern]) => pattern.test(item.prompt));
    expect(matches, item.prompt).toHaveLength(1);
    const expected = matches[0][1](item.prompt.match(matches[0][0])!, item);
    if ("pick" in expected) {
      expect(item.choices!.filter((c) => expected.pick(c.label)).map((c) => c.id), item.prompt).toEqual([item.answer]);
    } else {
      expect(eq(fraction(item.answer), expected.value), `${item.prompt} -> ${item.answer}`).toBe(true);
      if (item.responseType === "whole_number") expect(item.answer).toMatch(/^\d+$/);
      for (const wrong of Object.keys(item.misconceptions ?? {})) expect(eq(fraction(wrong), expected.value)).toBe(false);
    }
  });
});
