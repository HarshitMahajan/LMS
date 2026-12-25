import { describe, expect, it } from "vitest";
import type { CurriculumRelease, Item, Skill } from "@/domain/curriculum";
import { validateRelease } from "@/domain/rules/publish";
import { ratioTablePack as pack } from "@/server/curriculum/ratio-table";
import { release } from "@/server/curriculum/release";

const numbers = (text: string) => (text.match(/\d+/g) ?? []).map(Number);
const right = (item: Item) => item.choices!.find((c) => c.id === item.answer)!.label;
const shows = (text: string, value: string) => new RegExp(`(?<![\\d/])${value}(?![\\d/])`).test(text);

/** Reads the labelled rows out of the prompt, then solves by cross products with row 1. */
function solveTable(prompt: string): [number, number] {
  const rows = [...prompt.matchAll(/Row \d: (\d+|\?) [^,]+, (\d+|\?) /g)].map((m) => [m[1], m[2]]);
  const [a, b] = rows[0].map(Number);
  for (const [m, n] of rows.slice(1, -1)) expect(a * Number(n)).toBe(b * Number(m));
  const [x, y] = rows.at(-1)!;
  return x === "?" ? [Number(y) * a, b] : [Number(x) * b, a];
}

describe("ratio-table pack", () => {
  it.each(pack.items.map((i) => [i.id, i] as const))("%s has the answer its prompt implies", (_, item) => {
    if (item.family.includes(":odd-row-")) {
      const rows = item.choices!.map((c) => numbers(c.label));
      const misfits = rows.filter(([x, y]) => rows.filter(([m, n]) => x * n === y * m).length === 1);
      expect(misfits).toEqual([numbers(right(item))]);
    } else if (item.family.includes(":row-belongs-")) {
      const [a, b] = numbers(item.prompt);
      expect(item.choices!.filter((c) => numbers(c.label)[0] * b === numbers(c.label)[1] * a).map((c) => c.id)).toEqual([item.answer]);
    } else if (item.family.includes(":method-")) {
      const [, a, b, , , , target] = numbers(item.prompt);
      const value = (label: string) => {
        const [m, n] = numbers(label.split(": ")[1]);
        return label.includes("×") ? m * n : m + (n ?? 0);
      };
      expect(item.choices!.filter((c) => value(c.label) * a === target * b).map((c) => c.id)).toEqual([item.answer]);
    } else if (item.family.includes(":fix-error-")) {
      const [a, b, target] = numbers(item.prompt);
      const claims = item.choices!.map((c) => ({ id: c.id, claim: numbers(c.label).at(-1)! }));
      expect(claims.filter((c) => c.claim * a === target * b).map((c) => c.id)).toEqual([item.answer]);
      const claimed = Number(/get (\d+) /.exec(item.prompt)![1]);
      expect(right(item).startsWith("Change nothing")).toBe(claimed * a === target * b);
      if (right(item).startsWith("Divide")) expect(numbers(right(item))[0] * target).toBe(a);
    } else {
      const [top, bottom] = solveTable(item.prompt);
      const [n, d = 1] = item.answer.split("/").map(Number);
      expect(n * bottom).toBe(top * d);
    }
  });

  it("never prints the answer in a hint, example or typed prompt", () => {
    for (const item of pack.items) {
      const text = [...item.hints, item.alternateExample!].join(" ");
      if (item.choices) expect(text).not.toContain(right(item));
      else {
        expect(shows(text, item.answer), item.id).toBe(false);
        expect(shows(item.prompt, item.answer), item.id).toBe(false);
      }
      expect(item.hints.length).toBeGreaterThanOrEqual(2);
      expect(new Set(item.hints).size).toBe(item.hints.length);
      expect(Object.keys(item.misconceptions ?? {}).length, item.id).toBeGreaterThan(0);
    }
  });

  it("has distinct choices, spread keys, clean articles and labelled misconceptions", () => {
    const keys: Record<string, number> = { a: 0, b: 0, c: 0, d: 0 };
    const labels = { ...release.misconceptionLabels, ...pack.misconceptionLabels };
    for (const item of pack.items) {
      expect(item.prompt).not.toMatch(/\ba [aeiou]|(^|\. )A [aeiou]|\b1 (more )?\w+s\b|undefined|NaN/);
      for (const code of Object.values(item.misconceptions ?? {})) expect(labels).toHaveProperty(code);
      if (!item.choices) continue;
      keys[item.answer]++;
      expect(new Set(item.choices.map((c) => c.label.toLowerCase().replace(/\s+/g, " ").trim())).size).toBe(4);
    }
    expect(Math.max(...Object.values(keys)) - Math.min(...Object.values(keys))).toBeLessThanOrEqual(1);
    expect(new Set(pack.items.map((i) => i.family)).size).toBe(pack.items.length);
  });

  it("matches task types across forms and passes release validation", () => {
    const shape = (form: string) => pack.items.filter((i) => i.form === form).map((i) => i.responseType);
    expect(shape("B")).toEqual(shape("A"));
    expect(shape("C")).toEqual(shape("A"));
    const base = release.skills.filter((s) => s.id === "ratio-describe" || s.id === "ratio-scale");
    const skills: Skill[] = [...base, pack.skill];
    const mini: CurriculumRelease = { ...release, id: "mini", skills, items: [...release.items.filter((i) => base.some((s) => s.id === i.skillId)), ...pack.items] };
    expect(validateRelease(mini).filter((r) => !r.passed)).toEqual([]);
  });
});
