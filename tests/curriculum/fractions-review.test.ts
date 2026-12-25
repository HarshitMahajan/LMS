import { describe, expect, it } from "vitest";
import type { Item } from "@/domain/curriculum";
import { release } from "@/server/curriculum/release";

/* Rules that hold across the whole fractions strand, not inside one pack. */
const skills = release.skills.filter((s) => s.strand === "fractions");
const ids = new Set(skills.map((s) => s.id));
const items = release.items.filter((i) => ids.has(i.skillId));
const keyText = (i: Item) => i.choices?.find((c) => c.id === i.answer)?.label ?? i.answer;
const fractions = (text: string) => text.match(/\d+\/\d+/g) ?? [];
const value = (text: string) => {
  const [n, d = 1] = text.split("/").map(Number);
  return n / d;
};

/** Items that show someone's work or claim and ask whether it holds. */
const isClaim = (i: Item) => /\b(says|writes)\b/.test(i.prompt) && !i.prompt.includes("tell you?");
const claimHolds = (i: Item) => /^(Yes|Nothing|There is no mistake|The answer \S+ is correct|\w+ is right)/.test(keyText(i));

describe("fractions strand", () => {
  it("has students who are right as well as wrong, spread evenly over the forms", () => {
    const claims = items.filter(isClaim);
    expect(claims.length).toBeGreaterThan(35);
    const right = claims.filter(claimHolds);
    expect(right.length / claims.length).toBeGreaterThan(0.25);
    expect(right.length / claims.length).toBeLessThan(0.5);
    const perForm = (["A", "B", "C"] as const).map((form) => right.filter((i) => i.form === form).length);
    expect(Math.min(...perForm)).toBeGreaterThanOrEqual(3);
    expect(Math.max(...perForm) - Math.min(...perForm)).toBeLessThanOrEqual(1);
    // Within a skill, "the student is always wrong" and "always right" both fail as a rule of thumb.
    for (const skill of skills) {
      const mine = claims.filter((i) => i.skillId === skill.id && i.pool === "check");
      if (mine.length) expect(new Set(mine.map(claimHolds)).size, skill.id).toBe(2);
    }
  });

  it.each(items.filter((i) => i.pool === "practice").map((i) => [i.id, i] as const))("%s has an example with other fractions and another answer", (_, item) => {
    const example = item.alternateExample!;
    const asked = [...fractions(item.prompt), ...(item.choices ? fractions(keyText(item)) : [])];
    expect(fractions(example).filter((f) => asked.includes(f))).toEqual([]);
    if (item.responseType === "whole_number") expect(example.match(/\d+/g) ?? []).not.toContain(item.answer);
    if (item.responseType === "fraction") for (const f of fractions(example)) expect(value(f)).not.toBeCloseTo(value(item.answer), 9);
  });

  it("does not ask for the same typed answer twice in one spot across forms", () => {
    const seen = new Map<string, string[]>();
    for (const item of items.filter((i) => i.pool === "check" && !i.choices)) {
      const spot = `${item.skillId}-${item.id.slice(-1)}`;
      seen.set(spot, [...(seen.get(spot) ?? []), item.answer]);
    }
    const repeated = [...seen].filter(([, answers]) => new Set(answers.map(value)).size < answers.length).map(([spot]) => spot);
    expect(repeated).toEqual([]);
  });
});
