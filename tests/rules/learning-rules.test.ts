/** Probe, placement focus, routing suggestions, accommodations and report wording. */
import { describe, expect, it } from "vitest";
import { describeAccommodations, wantsBreaks, wantsLargeText } from "@/domain/rules/accommodations";
import { PROBE_MAX, nextPlacementStep, nextProbeItem, startAdvice, type Observation, type PlacementItem } from "@/domain/rules/placement";
import { percentOf } from "@/domain/rules/reporting";
import { evidenceFor, openPrerequisites, suggestPrerequisite } from "@/domain/rules/routing";

const skills = ["a", "b", "c", "d", "e"].map((id, i, all) => ({ id, order: i + 1, prerequisites: i ? [all[i - 1]] : [] }));
const bank: (PlacementItem & { skillId: string })[] = skills.flatMap((s) =>
  [1, 2, 3].map((n) => ({ id: `${s.id}${n}`, family: `f-${s.id}${n}`, strand: "x", band: n, skillId: s.id })));
const seen = (item: PlacementItem & { skillId: string }, correct: boolean): Observation =>
  ({ itemId: item.id, family: item.family, skillId: item.skillId, strand: item.strand, band: item.band, correct, unsure: false });

function probe(answer: (skillId: string, n: number) => boolean, prior: Observation[] = []) {
  const route = openPrerequisites("e", skills, new Set());
  const asked: Observation[] = [];
  for (let item = nextProbeItem(route, bank, prior, asked); item; item = nextProbeItem(route, bank, prior, asked)) {
    const skillId = item.skillId;
    asked.push(seen(item, answer(skillId, asked.filter((o) => o.skillId === skillId).length)));
  }
  return asked;
}

describe("prerequisite probe", () => {
  it("clears a skill on one correct answer and stops at the first gap after two misses", () => {
    expect(probe((id) => id === "a" || id === "b").map((o) => o.itemId)).toEqual(["a1", "b1", "c1", "c2"]);
  });
  it("lets a second and third question settle a single miss", () => {
    expect(probe((id, n) => id !== "a" || n > 0).map((o) => o.itemId)).toEqual(["a1", "a2", "a3", "b1", "c1", "d1"]);
  });
  it("never passes the cap and never repeats a family", () => {
    for (const pattern of [() => true, () => false, (_: string, n: number) => n > 0]) {
      const asked = probe(pattern);
      expect(asked.length).toBeLessThanOrEqual(PROBE_MAX);
      expect(new Set(asked.map((o) => o.family)).size).toBe(asked.length);
    }
  });
  it("asks nothing when placement already shows the gap, or when no question is left", () => {
    const missed = bank.filter((i) => i.skillId === "a").slice(0, 2).map((i) => seen(i, false));
    expect(probe(() => true, missed)).toEqual([]);
    const spent = bank.filter((i) => i.skillId === "a").slice(0, 2).map((i, n) => seen(i, n === 0));
    expect(nextProbeItem(["a"], bank.slice(0, 2), spent, [])).toBeNull();
  });
});

describe("placement", () => {
  it("prefers skills on the way to the goal, then spreads over the least measured skill", () => {
    expect(nextPlacementStep(bank, [], 6, new Set(["d"])).item!.id).toBe("d2");
    const first = nextPlacementStep(bank, [], 6).item!;
    const second = nextPlacementStep(bank, [seen(first, true)], 6).item!;
    expect(second.skillId).not.toBe(first.skillId);
  });
  it("suggests a lower band with support for mixed evidence and never guesses without evidence", () => {
    expect(startAdvice({ band: 3, confidence: "low", observations: 5 })).toContain("band 2 with support");
    expect(startAdvice({ band: 3, confidence: "high", observations: 5 })).toBe("Start at band 3.");
    expect(startAdvice({ band: null, confidence: "low", observations: 4 })).toContain("Uncertain");
    expect(startAdvice({ band: null, confidence: "unknown", observations: 0 })).toContain("Not measured");
  });
});

describe("routing", () => {
  it("tells missing and mixed evidence apart from a gap", () => {
    const e = (...marks: boolean[]) => marks.map((correct) => ({ skillId: "a", correct }));
    expect([evidenceFor("a", []), evidenceFor("a", e(true, false)), evidenceFor("a", e(false)), evidenceFor("a", e(true))]).toEqual(["weak", "weak", "negative", "positive"]);
  });
  it("suggests the nearest prerequisite, unvalidated ones first", () => {
    const graph = [...skills, { id: "z", order: 6, prerequisites: ["a", "d"] }];
    expect(suggestPrerequisite("z", graph, new Set())).toBe("d");
    expect(suggestPrerequisite("z", graph, new Set(["d"]))).toBe("a");
    expect(suggestPrerequisite("z", graph, new Set(["a", "d"]))).toBe("d");
    expect(suggestPrerequisite("a", graph, new Set())).toBeNull();
  });
});

describe("accommodations", () => {
  it("only claims what the app does", () => {
    const list = describeAccommodations(["Large text", "Frequent breaks", "Extra time on checks", "Read prompts aloud"]);
    expect(list.map((a) => a.delivery)).toEqual(["app", "app", "built_in", "staff"]);
    expect([wantsLargeText(["Large print"]), wantsBreaks(["Breaks as needed"]), wantsLargeText(["Read text aloud"]), wantsBreaks(["Breakfast first"])]).toEqual([true, true, false, false]);
  });
});

it("shows no percentage without a denominator", () => {
  expect([percentOf(1, 3), percentOf(0, 0)]).toEqual(["33%", null]);
});
