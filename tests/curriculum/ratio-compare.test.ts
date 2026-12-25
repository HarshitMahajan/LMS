import { describe, expect, it } from "vitest";
import type { CurriculumRelease, Item } from "@/domain/curriculum";
import { validateRelease } from "@/domain/rules/publish";
import { ratioComparePack as pack } from "@/server/curriculum/ratio-compare";
import { ratioTablePack } from "@/server/curriculum/ratio-table";
import { release } from "@/server/curriculum/release";

const numbers = (text: string) => (text.match(/\d+/g) ?? []).map(Number);
const right = (item: Item) => item.choices!.find((c) => c.id === item.answer)!.label;
const shows = (text: string, value: string) => new RegExp(`(?<![\\d/])${value}(?![\\d/])`).test(text);
const kindOf = (item: Item) => item.family.split(":")[1];

/** The verdict from cross products, as opposed to the common amount used by the templates. */
function verdict(item: Item): string {
  const [a, b, c, d] = numbers(item.prompt);
  const side = Math.sign(a * d - c * b);
  if (kindOf(item).startsWith("cheaper-")) {
    // The prompt prints items first, so a higher ratio here means more items for each dollar.
    return side === 0 ? "Both cost the same for each one" : side > 0 ? `${a} for $${b}` : `${c} for $${d}`;
  }
  if (kindOf(item).startsWith("faster-")) {
    const names = [...item.prompt.matchAll(/(?:^|\. )(.+?) \w+ \d+ /g)].map((m) => m[1]);
    return side === 0 ? "They go at the same speed" : names[side > 0 ? 0 : 1];
  }
  const names = [...item.prompt.matchAll(/([A-Z][a-z ]+ [AB]) has/g)].map((m) => m[1]);
  return side === 0 ? "They are the same" : names[side > 0 ? 0 : 1];
}

describe("ratio-compare pack", () => {
  it.each(pack.items.map((i) => [i.id, i] as const))("%s has the answer its prompt implies", (_, item) => {
    const kind = kindOf(item);
    const [a, b, c, d, e] = numbers(item.prompt);
    if (/^(stronger|cheaper|faster)-/.test(kind)) expect(right(item)).toBe(verdict(item));
    else if (kind.startsWith("equal-gap-")) {
      expect([b - a, d - c]).toEqual([e, e]);
      expect(a * d).not.toBe(c * b);
      expect(right(item)).toMatch(new RegExp(` ${a * d > c * b ? "A" : "B"} has more `));
      expect(item.choices!.filter((x) => x.label.includes("has more")).length).toBe(1);
      // The student is right only when the story names the stronger mixture instead of calling them equal.
      const named = /([AB]) tastes stronger/.exec(item.prompt)?.[1];
      expect(right(item).includes(" is right.")).toBe(named === (a * d > c * b ? "A" : "B"));
    } else if (kind.startsWith("same-as-")) {
      expect(item.choices!.filter((x) => numbers(x.label)[0] * b === numbers(x.label)[1] * a).map((x) => x.id)).toEqual([item.answer]);
    } else if (kind.startsWith("method-")) {
      const fair = item.choices!.filter((x) => x.label.startsWith("Find the cost of"));
      expect(fair.map((x) => x.id)).toEqual([item.answer]);
      expect([numbers(fair[0].label)[0] % a, numbers(fair[0].label)[0] % c]).toEqual([0, 0]);
    } else if (kind.startsWith("match-")) expect(Number(item.answer) * b).toBe(a * c);
    else if (kind.startsWith("gap-")) expect(Number(item.answer) * b * d).toBe(e * Math.abs(a * d - c * b));
    else if (kind.startsWith("strongest-")) {
      const n = numbers(item.prompt);
      const values = [0, 2, 4].map((i) => n[i] / n[i + 1]);
      expect(new Set(values).size).toBe(3);
      expect(right(item)).toBe(`Punch ${"ABC"[values.indexOf(Math.max(...values))]}`);
    } else throw new Error(`No independent check for ${kind}`);
  });

  it("never prints the answer in a hint, example or typed prompt", () => {
    for (const item of pack.items) {
      const text = [...item.hints, item.alternateExample!].join(" ");
      if (item.choices) expect(text).not.toContain(right(item));
      else {
        expect(shows(text, item.answer), item.id).toBe(false);
        expect(shows(item.prompt, item.answer), item.id).toBe(false);
      }
      expect(new Set(item.hints).size).toBeGreaterThanOrEqual(2);
      expect(Object.keys(item.misconceptions ?? {}).length, item.id).toBeGreaterThan(0);
    }
  });

  it("has distinct choices, spread keys, clean wording and labelled misconceptions", () => {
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

  it("uses the same task sequence and one equal pair in every form", () => {
    const form = (f: string) => pack.items.filter((i) => i.form === f);
    const shape = (f: string) => form(f).map((i) => /^(stronger|cheaper|faster|gap|equal-gap)/.exec(kindOf(i))![0]);
    expect(shape("B")).toEqual(shape("A"));
    expect(shape("C")).toEqual(shape("A"));
    for (const f of ["A", "B", "C"]) expect(form(f).filter((i) => i.choices && /same/.test(right(i)) && !kindOf(i).startsWith("equal")).length).toBe(1);
  });

  it("passes release validation with its prerequisites", () => {
    const skills = [...release.skills, ratioTablePack.skill, pack.skill];
    const mini: CurriculumRelease = { ...release, id: "mini", skills: [...new Map(skills.map((s) => [s.id, s])).values()], items: [...new Map([...release.items, ...ratioTablePack.items, ...pack.items].map((i) => [i.id, i])).values()] };
    expect(validateRelease(mini).filter((r) => !r.passed)).toEqual([]);
  });
});
