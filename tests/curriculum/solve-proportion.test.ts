import { describe, expect, it } from "vitest";
import type { Item } from "@/domain/curriculum";
import { solveProportionPack } from "@/server/curriculum/solve-proportion";

/*
 * Keys are checked from the printed text. A typed answer must make the two ratios equal (or match a step-by-step count)
 * and be the only whole number that does. Checks shared by all proportion packs are in proportion-equation.test.ts.
 */
type Expected = { solves: (v: number) => boolean } | { pick: (label: string) => boolean };
type Rule = [RegExp, (m: RegExpMatchArray) => Expected];
const n = Number;
/** a : b = c : v */
const sameRatio = (a: string, b: string, c: string): Expected => ({ solves: (v) => n(a) * v === n(b) * n(c) });

/** Read and sorted by hand: the one problem in each set where doubling one quantity doubles the other. */
const PROPORTIONAL = [
  "What do 10 pens cost?", "What do 7 of these bags weigh?", "What area do 12 of these tiles cover?",
  "How many scoops fill 9 feeders of the same size?", "How many bottles does it fill in 20 seconds?", "How many cups serve 24 people if everyone gets the same amount?",
];
const NOT_PROPORTIONAL = /years? old|years?\. How tall|more sticker|laps ahead|clothesline|watch it together|sing it together|same pot|same route together|spread out|\$\d+ (?:to|plus)|A pool holds|A plant is/;

/** Solves "a/b = c/x" or "a/b = x/c" by trying values in quarters. */
function solveProportion(label: string): number[] {
  const [a, b, c, d] = label.split(/ = |\//);
  const cross = (x: number) => Math.abs((a === "x" ? x : n(a)) * (d === "x" ? x : n(d)) - n(b) * (c === "x" ? x : n(c))) < 1e-9;
  return Array.from({ length: 4000 }, (_, i) => (i + 1) / 4).filter(cross);
}

const RULES: Rule[] = [
  [/^\D*(\d+)\D+(\d+)\D*(?:\d+ minutes and keeps the same speed\.)?.*Let x be .*?(\d+).* Which proportion is correct\?$/, (m) => {
    // "fills 18 buckets in 5 minutes" names the output first; every other prompt names the input first.
    const outputFirst = m[0].startsWith("A pump");
    const [a, b] = outputFirst ? [n(m[2]), n(m[1])] : [n(m[1]), n(m[2])];
    const value = (n(m[3]) / a) * b;
    return { pick: (label) => solveProportion(label).some((x) => Math.abs(x - value) < 1e-9) };
  }],
  [/^(\d+) (?:identical|lemons)\D+?(\d+)[^.]*\. \D+(\d+) (?:of these|lemons)/, (m) => sameRatio(m[1], m[2], m[3])],
  [/^On .+?, (\d+) \w+ stand for (\d+) \w+\. .+? (\d+) .+\?$/, (m) => sameRatio(m[1], m[2], m[3])],
  [/^A scale \w+ of .+ uses (\d+) \w+ for every (\d+) \w+\. .+? (\d+) /, (m) => sameRatio(m[2], m[1], m[3])],
  [/is made with (\d+) .+ for every (\d+) .+ and nothing else\. How many .+ are in (\d+) /, (m) => {
    // Build the mix one batch at a time until the total is reached.
    let [first, total] = [0, 0];
    while (total < n(m[3])) [first, total] = [first + n(m[1]), total + n(m[1]) + n(m[2])];
    expect(total).toBe(n(m[3]));
    return { solves: (v) => v === first };
  }],
  [/\$(\d+) (?:to start|for skates), plus \$(\d+) .+ The total for (\d+) hours is \$(\d+)\. \D+(\d+)/, (m) => {
    // Start from the printed total and add one hour at a time.
    expect(n(m[1]) + n(m[2]) * n(m[3])).toBe(n(m[4]));
    let total = n(m[4]);
    for (let h = n(m[3]); h < n(m[5]); h++) total += n(m[2]);
    return { solves: (v) => v === total };
  }],
  [/^\w+ is sorting word problems\./, () => ({ pick: (label) => PROPORTIONAL.some((p) => label.endsWith(p)) && !NOT_PROPORTIONAL.test(label) })],
  [/uses (\d+) .+ for every (\d+) .+\. \w+ uses (\d+) .+ keep the recipe the same\?$/, (m) => ({ pick: (label) => n(m[1]) * parseInt(label, 10) === n(m[2]) * n(m[3]) })],
];

describe("solve-proportion keys", () => {
  it.each(solveProportionPack.items.map((i) => [i.id, i] as const))("%s", (_, item: Item) => {
    const matches = RULES.filter(([pattern]) => pattern.test(item.prompt));
    expect(matches, item.prompt).toHaveLength(1);
    const expected = matches[0][1](item.prompt.match(matches[0][0])!);
    if ("pick" in expected) {
      expect(item.choices!.filter((c) => expected.pick(c.label)).map((c) => c.id), item.prompt).toEqual([item.answer]);
    } else {
      expect(Array.from({ length: 5000 }, (_, v) => v).filter(expected.solves), item.prompt).toEqual([n(item.answer)]);
    }
  });

  it("offers three clearly non-proportional problems beside each proportional one", () => {
    const sets = solveProportionPack.items.filter((i) => i.prompt.includes("sorting word problems"));
    expect(sets).toHaveLength(6);
    for (const set of sets) expect(set.choices!.filter((c) => NOT_PROPORTIONAL.test(c.label))).toHaveLength(3);
  });
});
