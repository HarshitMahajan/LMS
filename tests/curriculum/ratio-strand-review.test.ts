import { describe, expect, it } from "vitest";
import type { Item } from "@/domain/curriculum";
import { release } from "@/server/curriculum/release";

/* Rules agreed in the ratio and proportion review. They cover all 13 skills, including those without a pack test. */
const skills = release.skills.filter((s) => s.strand !== "fractions");
const items = release.items.filter((i) => skills.some((s) => s.id === i.skillId));
const label = (item: Item) => item.choices?.find((c) => c.id === item.answer)?.label ?? item.answer;
const tokens = (text: string) => text.match(/\d+(?:\.\d+)?(?:[/:]\d+)?/g) ?? [];

describe("ratio and proportion strands", () => {
  it("never shows the answer in an alternate example", () => {
    for (const item of items) {
      if (item.choices) expect(item.alternateExample, item.id).not.toContain(label(item));
      else expect(tokens(item.alternateExample!), item.id).not.toContain(item.answer);
    }
  });

  it("does not repeat an answer in one place across all three forms, or a typed answer in any two", () => {
    for (const skill of skills) {
      const forms = ["A", "B", "C"].map((f) => items.filter((i) => i.skillId === skill.id && i.form === f));
      for (let place = 0; place < 5; place++) {
        const set = forms.map((f) => f[place]);
        const distinct = new Set(set.map(label)).size;
        expect(distinct, `${skill.id} place ${place + 1}`).toBeGreaterThanOrEqual(set[0].choices ? 2 : 3);
      }
    }
  });

  // The student in the story is right in some items, and which form holds the right one differs between skills.
  const claims: [skill: string, family: string, right: RegExp, form: string][] = [
    ["ratio-table", "fix-error-", /^Change nothing/, "B"],
    ["ratio-compare", "equal-gap-", / is right\./, "C"],
    ["rate-problems", "fix-step-", /^Change nothing/, "A"],
    ["percent-of", "divide-error-", /^Yes/, "B"],
    ["unit-rate-fractions", "multiply-error-", /^Yes/, "C"],
    ["constant-proportionality", "reading-error-", /^Yes/, "A"],
    ["proportion-equation", "judge-", /^It is correct/, "B"],
  ];
  it.each(claims)("%s has a student who is right in one form only", (skill, family, right, form) => {
    const checks = items.filter((i) => i.skillId === skill && i.pool === "check" && i.family.includes(`:${family}`));
    expect(checks).toHaveLength(3);
    expect(checks.filter((i) => right.test(label(i))).map((i) => i.form)).toEqual([form]);
  });

  it("puts the unknown in the same place in the set-up item of every form", () => {
    const setUps = items.filter((i) => i.pool === "check" && i.family.includes(":set-up-"));
    expect(setUps).toHaveLength(3);
    for (const item of setUps) expect(label(item)).toMatch(/= x\/\d+$/);
  });

  it("uses more than one kind of mistake in the two-step rate items", () => {
    const codes = items.filter((i) => i.family.includes(":fix-step-") && !/^Change nothing/.test(label(i)))
      .map((i) => i.misconceptions![i.choices!.find((c) => c.label.startsWith("Change nothing"))!.id]);
    expect(new Set(codes).size).toBe(codes.length);
  });
});
