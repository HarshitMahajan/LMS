import { describe, expect, it } from "vitest";
import type { Item } from "@/domain/curriculum";
import { percentChangePack } from "@/server/curriculum/percent-change";

/*
 * Keys are checked from the printed text in whole hundredths, by building an amount from 1% pieces or by testing which
 * whole number fits. Checks shared by all proportion packs are in proportion-equation.test.ts.
 */
type Expected = { solves: (v: number) => boolean } | { pick: (label: string) => boolean };
type Rule = [RegExp, (m: RegExpMatchArray) => Expected];
const n = Number;
/** The amount after the change, in hundredths of a unit: one hundredth of the start for each percent kept or added. */
const after = (start: number, percent: number) => Array.from({ length: 100 + percent }, () => start).reduce((a, b) => a + b, 0);
const becomes = (hundredths: number): Expected => ({ solves: (v) => v * 100 === hundredths });

const evaluate = (label: string) => {
  const [, a, sign, b] = /^(\d+) ([×+−]) (\d+(?:\.\d+)?)$/.exec(label)!;
  return Math.round(100 * (sign === "×" ? n(a) * n(b) : sign === "+" ? n(a) + n(b) : n(a) - n(b)));
};

const RULES: Rule[] = [
  [/^The regular price of .+ is \$(\d+)\. Today it is (\d+)% off\./, (m) => becomes(after(n(m[1]), -n(m[2])))],
  [/costs \$(\d+)\. The customer adds a (\d+)% tip\./, (m) => becomes(after(n(m[1]), n(m[2])))],
  [/ is \$(\d+) before tax\. The sales tax is (\d+)%\./, (m) => becomes(after(n(m[1]), n(m[2])))],
  [/ had (\d+) .+ (\d+)% (fewer|more)\. How many/, (m) => becomes(after(n(m[1]), (m[3] === "more" ? 1 : -1) * n(m[2])))],
  [/^\D+(\d+)\D+(\d+)\D+What is the percent (increase|decrease)\?/, (m) => {
    expect(n(m[2]) > n(m[1])).toBe(m[3] === "increase");
    return { solves: (v) => after(n(m[1]), m[3] === "increase" ? v : -v) === n(m[2]) * 100 };
  }],
  [/costs \$(\d+)\. (?:Its|The) price goes (up|down) (\d+)%\. Which expression/, (m) => ({
    pick: (label) => evaluate(label) === after(n(m[1]), (m[2] === "up" ? 1 : -1) * n(m[3])),
  })],
  [/costs \$(\d+)\. The price goes up (\d+)%\. Later, the new price goes down (\d+)%\. How does/, (m) => {
    const final = after(after(n(m[1]), n(m[2])), -n(m[3])) / 10_000;
    const verdict = final < n(m[1]) ? "It is less," : final > n(m[1]) ? "It is more," : "It is the same,";
    return { pick: (label) => label.startsWith(verdict) };
  }],
  [/costs \$(\d+)\. The price goes up (\d+)%\. Later, the new price goes down (\d+)%\. What is the final/, (m) => ({ solves: (v) => v * 10_000 === after(after(n(m[1]), n(m[2])), -n(m[3])) })],
  [/ is \$(\d+)\. One coupon takes (\d+)% off\. Another takes \$(\d+) off\./, (m) => ({
    pick: (label) => {
      const [first, second] = [after(n(m[1]), -n(m[2])), (n(m[1]) - n(m[3])) * 100];
      return first !== second && label === (first < second ? `${m[2]}% off` : `$${m[3]} off`);
    },
  })],
  // 5 more than 20 is right only if the increase is found from the first game's number.
  [/^A team had (\d+) fans at its first game and (\d+) at its second\. .+ What should Ana change\?$/, (m) => ({
    pick: (label) => {
      const base = /divide (\d+) by (\d+), the starting number/.exec(label);
      return base !== null && after(n(base[2]), (100 * n(base[1])) / n(base[2])) === n(m[2]) * 100 && base[2] === m[1];
    },
  })],
  [/ is \$(\d+)\. It is (\d+)% off, and then (\d+)% sales tax/, (m) => ({ solves: (v) => v * 10_000 === after(after(n(m[1]), -n(m[2])), n(m[3])) })],
];

describe("percent-change keys", () => {
  it.each(percentChangePack.items.map((i) => [i.id, i] as const))("%s", (_, item: Item) => {
    const matches = RULES.filter(([pattern]) => pattern.test(item.prompt));
    expect(matches, item.prompt).toHaveLength(1);
    const expected = matches[0][1](item.prompt.match(matches[0][0])!);
    if ("pick" in expected) {
      expect(item.choices!.filter((c) => expected.pick(c.label)).map((c) => c.id), item.prompt).toEqual([item.answer]);
    } else {
      const candidates = Array.from({ length: 101 }, (_, v) => v).concat(Array.from({ length: 900 }, (_, v) => v + 101));
      const inRange = item.prompt.includes("percent decrease") ? candidates.slice(0, 101) : candidates;
      expect(inRange.filter(expected.solves), item.prompt).toEqual([n(item.answer)]);
    }
  });
});
