import { describe, expect, it } from "vitest";
import type { CurriculumRelease, Item } from "@/domain/curriculum";
import { validateRelease } from "@/domain/rules/publish";
import { rateProblemsPack as pack } from "@/server/curriculum/rate-problems";
import { release } from "@/server/curriculum/release";

const numbers = (text: string) => (text.match(/\d+/g) ?? []).map(Number);
const right = (item: Item) => item.choices!.find((c) => c.id === item.answer)!.label;
const shows = (text: string, value: string) => new RegExp(`(?<![\\d/])${value}(?![\\d/])`).test(text);
const kindOf = (item: Item) => item.family.split(":")[1];

/** Evaluates the printed calculations, e.g. "(20 ÷ 5) × 8". */
function evaluate(label: string): number {
  const inner = /\((\d+) (.) (\d+)\)/.exec(label);
  const op = (a: number, o: string, b: number) => (o === "÷" ? a / b : o === "×" ? a * b : o === "−" ? a - b : a + b);
  const flat = inner ? label.replace(inner[0], String(op(+inner[1], inner[2], +inner[3]))) : label;
  const [a, o, b] = flat.split(" ");
  return op(+a, o, +b);
}

/** Answers as [top, bottom], from proportions on the printed totals and never from a unit rate. */
function solve(item: Item): [number, number] {
  const n = numbers(item.prompt);
  const kind = kindOf(item);
  if (kind.startsWith("new-total-")) return [n[1] * n[2], n[0]];
  if (kind.startsWith("budget-")) return [n[0] * n[2], n[1]];
  if (kind.startsWith("change-")) return [n[3] * n[0] - n[1] * n[2], n[0]];
  if (kind.startsWith("time-left-")) return [n[0] * n[2] - n[1] * n[2], n[1]];
  if (kind.startsWith("together-")) return [n[4] * (n[0] * n[3] + n[2] * n[1]), n[1] * n[3]];
  if (kind.startsWith("how-many-more-")) return [n[4] * Math.abs(n[0] * n[3] - n[2] * n[1]), n[1] * n[3]];
  if (kind.startsWith("fraction-use-")) return [n[0] * n[2], n[1]];
  throw new Error(`No independent check for ${kind}`);
}

describe("rate-problems pack", () => {
  it.each(pack.items.map((i) => [i.id, i] as const))("%s has the answer its prompt implies", (_, item) => {
    const n = numbers(item.prompt);
    if (item.choices) {
      const kind = kindOf(item);
      if (kind.startsWith("fix-step-")) {
        // The keyed step must be the first one in the story that is wrong: a rate of amount ÷ time, then goal ÷ rate.
        const [one, two] = [...item.prompt.matchAll(/Step \d: .+? = (\d+)/g)].map((m) => Number(m[1]));
        const step = one * n[1] !== n[0] ? "Fix step 1" : two * one !== n[2] ? "Fix step 2" : "Change nothing";
        expect(right(item).startsWith(step)).toBe(true);
      }
      // Every prompt prints: amount, matching amount, new amount.
      const target = (n[2] * n[1]) / n[0];
      const value = (label: string) => {
        if (!kind.startsWith("fix-step-")) return evaluate(label);
        return label.endsWith("minutes.") || label.endsWith("is correct.") ? numbers(label.replace(/^Fix step \d/, "")).at(-1)! : NaN;
      };
      expect(item.choices.filter((c) => Math.abs(value(c.label) - target) < 1e-9).map((c) => c.id)).toEqual([item.answer]);
    } else {
      const [top, bottom] = solve(item);
      const [a, b = 1] = item.answer.split("/").map(Number);
      expect(a * bottom).toBe(top * b);
      expect(top).toBeGreaterThan(0);
    }
  });

  it("asks for a sum or difference that matches the wording", () => {
    for (const item of pack.items.filter((i) => kindOf(i).startsWith("how-many-more-"))) {
      const n = numbers(item.prompt);
      const names = [...item.prompt.matchAll(/(The \w+ \w+) \w+ \d+/g)].map((m) => m[1].toLowerCase());
      const faster = names[n[0] * n[3] > n[2] * n[1] ? 0 : 1];
      expect(item.prompt).toMatch(new RegExp(`does ${faster} finish than`));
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

  it("uses the same task sequence in every form", () => {
    const shape = (f: string) => pack.items.filter((i) => i.form === f).map((i) => /^(change|time-left|together|fraction-use|fix-step)/.exec(kindOf(i))![0]);
    expect(shape("B")).toEqual(shape("A"));
    expect(shape("C")).toEqual(shape("A"));
  });

  it("passes release validation with its prerequisites", () => {
    const skills = [...new Map([...release.skills, pack.skill].map((s) => [s.id, s])).values()];
    const items = [...new Map([...release.items, ...pack.items].map((i) => [i.id, i])).values()];
    const mini: CurriculumRelease = { ...release, id: "mini", skills, items };
    expect(validateRelease(mini).filter((r) => !r.passed)).toEqual([]);
  });
});
