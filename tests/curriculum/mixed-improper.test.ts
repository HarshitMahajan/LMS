import { describe, expect, it } from "vitest";
import type { CurriculumRelease, Item, Skill } from "@/domain/curriculum";
import { misconceptionFor } from "@/domain/rules/answers";
import { validateRelease } from "@/domain/rules/publish";
import { mixedImproperPack as pack } from "@/server/curriculum/mixed-improper";
import { release } from "@/server/curriculum/release";

/* Keys are worked out from the words a student reads. Wholes are built up or removed one at a time, never multiplied or divided. */
type Q = [number, number];
type Expected = { value: Q } | { pick: (label: string) => boolean };
type Rule = [RegExp, (m: RegExpMatchArray, item: Item) => Expected];
const n = Number;
const ORDINAL: Record<string, number> = { thirds: 3, fourths: 4, fifths: 5, sixths: 6, eighths: 8, tenths: 10, twelfths: 12 };

/** Parts in w wholes and some extra parts, by repeated addition. */
const parts = (w: number, extra: number, d: number) => {
  let total = extra;
  for (let i = 0; i < w; i++) total += d;
  return total;
};
/** Full wholes and leftover parts, by repeated subtraction. */
const split = (top: number, d: number) => {
  let wholes = 0;
  while (top >= d) {
    top -= d;
    wholes++;
  }
  return { wholes, left: top };
};
const mixedValue = (text: string): Q => {
  const [, w, a, b] = text.match(/^(\d+) and (\d+)\/(\d+)$/)!.map(Number);
  return [parts(w, a, b), b];
};

const RULES: Rule[] = [
  [/^Write (\d+ and \d+\/\d+) as one fraction\.$/, (m) => ({ value: mixedValue(m[1]) })],
  [/^Which mixed number equals (\d+)\/(\d+)\?$/, (m) => ({ pick: (label) => same(mixedValue(label), [n(m[1]), n(m[2])]) })],
  [/^(\d+)\/(\d+) can be written as a whole number and a fraction less than 1/, (m) => ({ value: [split(n(m[1]), n(m[2])).wholes, 1] })],
  [/^Fill in the missing number: (\d+)\/(\d+) = (\d+) and \?\/(\d+)$/, (m) => {
    const { wholes, left } = split(n(m[1]), n(m[2]));
    expect([m[4], wholes]).toEqual([m[2], n(m[3])]);
    return { value: [left, 1] };
  }],
  [/is cut into (\d+) equal .+ are (\d+) whole .+ and (\d+) more .+ How many (\w+) of/, (m) => {
    expect(ORDINAL[m[4]]).toBe(n(m[1]));
    return { value: [parts(n(m[2]), n(m[3]), n(m[1])), 1] };
  }],
  [/needs (\d+ and \d+\/\d+) cups of .+ holds 1\/(\d+) cup\. How many times/, (m) => {
    const [top, d] = mixedValue(m[1]);
    expect(d).toBe(n(m[2]));
    return { value: [top, 1] };
  }],
  [/cuts each .+ into (\d+) equal \w+ and serves (\d+) .+ Do not count the extra \w+\.$/, (m) => ({ value: [split(n(m[2]), n(m[1])).wholes, 1] })],
  [/^\w+ writes (\d+) and (\d+)\/(\d+) as (\d+)\/(\d+)\. The top number came from (?:adding (\d+) \+ (\d+)|(\d+) × (\d+) \+ (\d+))\./, (m) => {
    const right = n(m[4]) === parts(n(m[1]), n(m[2]), n(m[3]));
    expect(right ? [m[8], m[9], m[10], m[5]] : [m[6], m[7], m[5], n(m[4])]).toEqual(right ? [m[1], m[3], m[2], m[3]] : [m[1], m[2], m[3], n(m[1]) + n(m[2])]);
    return { pick: (label) => {
      if (right) {
        const why = label.match(/^Nothing, because (\d+) wholes are (\d+) (\w+)$/);
        return why !== null && why[1] === m[1] && ORDINAL[why[3]] === n(m[3]) && n(why[2]) === parts(n(m[1]), 0, n(m[3]));
      }
      const change = label.match(/^Change the (\d+) wholes into (\d+) (\w+) before adding$/);
      return change !== null && change[1] === m[1] && ORDINAL[change[3]] === n(m[3]) && n(change[2]) === parts(n(m[1]), 0, n(m[3]));
    } };
  }],
  [/^On a number line, (\d+)\/(\d+) is between which two whole numbers\?$/, (m) => ({
    pick: (label) => {
      const [low, high] = label.split(" and ").map(Number);
      return high - low === 1 && parts(low, 0, n(m[2])) < n(m[1]) && n(m[1]) < parts(high, 0, n(m[2]));
    },
  })],
  [/^Which reason explains why (\d+)\/(\d+) is greater than 1\?$/, (m) => {
    expect(n(m[1])).toBeGreaterThan(n(m[2]));
    return { pick: (label) => {
      const reason = label.match(/^(\d+) (\w+) make 1, and (\d+) is more than (\d+)$/);
      return reason !== null && reason[1] === m[2] && reason[3] === m[1] && ORDINAL[reason[2]] === n(m[2]) && reason[4] === m[2];
    } };
  }],
];

const items = pack.items;
const parse = (text: string): Q => {
  const [a, b = 1] = text.split("/").map(Number);
  return [a, b];
};
const same = (a: Q, b: Q) => a[0] * b[1] === b[0] * a[1];
const pool = (name: Item["pool"]) => items.filter((i) => i.pool === name);

describe("mixed-improper pack", () => {
  it("passes the publish checks as a mini release with its prerequisite stubbed", () => {
    const stub: Skill = { ...pack.skill, id: "frac-represent", prerequisites: [], standard: "CCSS 3.NF.A.1" };
    const stubItems = items.map((i) => ({ ...i, id: `stub-${i.id}`, skillId: stub.id, family: `stub-${i.family}` }));
    const mini: CurriculumRelease = { ...release, id: "mini", skills: [stub, pack.skill], items: [...stubItems, ...items], misconceptionLabels: pack.misconceptionLabels };
    expect(validateRelease(mini).filter((r) => !r.passed)).toEqual([]);
  });

  it("has full pools with no repeated family or prompt, and spreads the correct choice", () => {
    expect((["practice", "check", "retention", "placement", "public"] as const).map((p) => pool(p).length)).toEqual([8, 15, 3, 6, 5]);
    expect(new Set(items.map((i) => i.family)).size).toBe(items.length);
    expect(new Set(items.map((i) => i.prompt)).size).toBe(items.length);
    const spots = ["a", "b", "c", "d"].map((id) => items.filter((i) => i.choices && i.answer === id).length);
    expect(Math.max(...spots) - Math.min(...spots)).toBeLessThanOrEqual(1);
  });

  it("uses the same task order in every check form", () => {
    const shape = (form: string) => pool("check").filter((i) => i.form === form).map((i) => RULES.findIndex(([p]) => p.test(i.prompt)));
    expect(new Set(shape("A")).size).toBe(5);
    expect(shape("B")).toEqual(shape("A"));
    expect(shape("C")).toEqual(shape("A"));
  });

  it("never converts the same amount twice, so one item cannot give away another", () => {
    const amounts = items.flatMap((i) => {
      const mixed = i.prompt.match(/\d+ and \d+\/\d+/);
      const top = mixed ? mixedValue(mixed[0]) : /^(Each|A |On)/.test(i.prompt) && !/number line/.test(i.prompt) ? null : parse(i.prompt.match(/\d+\/\d+/)![0]);
      return top ? [top.join("/")] : [];
    });
    expect(amounts.length).toBeGreaterThan(28);
    expect(new Set(amounts).size).toBe(amounts.length);
  });

  it("labels every misconception code", () => {
    const labels = { ...release.misconceptionLabels, ...pack.misconceptionLabels };
    for (const item of items) for (const code of Object.values(item.misconceptions ?? {})) expect(labels[code], code).toBeTruthy();
  });

  it.each(items.map((i) => [i.id, i] as const))("%s is correct and keeps its answer out of the help", (_, item) => {
    const matches = RULES.filter(([p]) => p.test(item.prompt));
    expect(matches, item.prompt).toHaveLength(1);
    const expected = matches[0][1](item.prompt.match(matches[0][0])!, item);
    const help = [...item.hints, item.alternateExample!];
    expect(item.hints.length).toBeGreaterThanOrEqual(2);
    expect(help.every(Boolean)).toBe(true);
    expect(item.explanation.length).toBeGreaterThan(20);

    if ("pick" in expected) {
      const labels = item.choices!.map((c) => c.label);
      expect(item.choices!.filter((c) => expected.pick(c.label)).map((c) => c.id), item.prompt).toEqual([item.answer]);
      expect(new Set(labels.map((l) => l.toLowerCase())).size).toBe(4);
      if (item.prompt.startsWith("Which mixed number")) {
        const values = labels.map(mixedValue);
        values.forEach((a, i) => values.slice(i + 1).forEach((b) => expect(same(a, b), labels.join(", ")).toBe(false)));
      }
      expect(Object.keys(item.misconceptions!).sort()).toEqual(item.choices!.map((c) => c.id).filter((id) => id !== item.answer).sort());
      const right = item.choices!.find((c) => c.id === item.answer)!.label;
      for (const text of help) expect(text.toLowerCase()).not.toContain(right.toLowerCase());
      return;
    }
    expect(same(parse(item.answer), expected.value), `${item.prompt} -> ${item.answer}`).toBe(true);
    expect(item.answer).toMatch(item.responseType === "fraction" ? /^\d+\/\d+$/ : /^\d+$/);
    expect(Object.keys(item.misconceptions!).length).toBeGreaterThanOrEqual(2);
    for (const slip of Object.keys(item.misconceptions!)) expect(misconceptionFor(item, slip), slip).toBeTruthy();
    for (const text of help) {
      if (item.responseType === "fraction") for (const f of text.match(/\d+\/\d+/g) ?? []) expect(same(parse(f), expected.value), text).toBe(false);
      else expect(text.match(/\d+/g) ?? [], text).not.toContain(item.answer);
    }
  });
});
