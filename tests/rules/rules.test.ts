import { describe, expect, it } from "vitest";
import { isCorrect, isWellFormed, misconceptionFor, parseRational } from "@/domain/rules/answers";
import { pickForm, retentionWindow, scoreCheck, scoreRetention } from "@/domain/rules/assessment";
import { PLACEMENT_MAX, PLACEMENT_MIN, estimateBand, nextPlacementStep, type Observation, type PlacementItem } from "@/domain/rules/placement";
import { findCycle, validateRelease } from "@/domain/rules/publish";
import { routeToGoal } from "@/domain/rules/routing";
import { presenceOf, recordPracticeAnswer } from "@/domain/rules/signals";
import { release } from "@/server/curriculum/release";

describe("exact scoring", () => {
  const half = { responseType: "fraction" as const, answer: "1/2", misconceptions: { "2/1": "reversed-order" } };
  it("accepts equivalent fractions without rounding", () => {
    for (const answer of ["1/2", "2/4", " 50 / 100 ", "50000000000000001/100000000000000002"]) expect(isCorrect(half, answer)).toBe(true);
    expect(isCorrect(half, "50000000000000001/100000000000000000")).toBe(false);
    expect(isCorrect({ responseType: "whole_number", answer: "4" }, "8/2")).toBe(false);
    expect(parseRational("1/0")).toBeNull();
    expect(parseRational("0.5")).toBeNull();
    expect(isWellFormed("multiple_choice", "d", ["a", "b"])).toBe(false);
  });
  it("maps mistakes, including equivalent forms of them", () => {
    expect(misconceptionFor(half, "4/2")).toBe("reversed-order");
    expect(misconceptionFor(half, "2/4")).toBeNull();
  });
});

describe("check and retention rules", () => {
  it("applies 4/5, 3/5 and lower scores", () => {
    expect(scoreCheck(5, 0).outcome).toBe("validated");
    expect(scoreCheck(4, 3)).toMatchObject({ outcome: "validated", corrective: false, staffReview: false });
    expect(scoreCheck(3, 0)).toMatchObject({ outcome: "continue_practice", corrective: true, staffReview: false });
    expect(scoreCheck(2, 0)).toMatchObject({ outcome: "needs_support", staffReview: false });
    expect(scoreCheck(0, 1).staffReview).toBe(true);
  });
  it("retains at 2 of 3 and schedules days 7 to 14", () => {
    expect([scoreRetention(3), scoreRetention(2), scoreRetention(1)]).toEqual(["retained", "retained", "review_due"]);
    const window = retentionWindow(new Date("2026-01-01T00:00:00Z"));
    expect([window.dueAt.toISOString().slice(0, 10), window.closesAt.toISOString().slice(0, 10)]).toEqual(["2026-01-08", "2026-01-15"]);
  });
  it("never reuses a seen family and reports exhaustion", () => {
    const forms = [{ form: "A", families: ["a1"] }, { form: "B", families: ["b1"] }];
    expect(pickForm(forms, new Set(["a1"]), 0)).toBe("B");
    expect(pickForm(forms, new Set(["a1", "b1"]), 1)).toBeNull();
  });
});

describe("placement", () => {
  const bank: PlacementItem[] = ["x", "y", "z"].flatMap((strand) =>
    Array.from({ length: 9 }, (_, i) => ({ id: `${strand}${i}`, family: `${strand}${i}`, strand, band: (i % 3) + 1 })));
  const run = (answer: (item: PlacementItem, index: number) => boolean) => {
    const seen: Observation[] = [];
    for (let step = nextPlacementStep(bank, seen, 6); step.item; step = nextPlacementStep(bank, seen, 6)) {
      const item = step.item;
      seen.push({ itemId: item.id, family: item.family, skillId: item.strand, strand: item.strand, band: item.band, correct: answer(item, seen.length), unsure: false });
    }
    return seen;
  };
  it("stays within the 12 to 18 item budget and never repeats a family", () => {
    for (const answer of [() => true, () => false, (_: PlacementItem, i: number) => i % 2 === 0, (_: PlacementItem, i: number) => i % 5 < 2]) {
      const seen = run(answer);
      expect(seen.length).toBeGreaterThanOrEqual(PLACEMENT_MIN);
      expect(seen.length).toBeLessThanOrEqual(PLACEMENT_MAX);
      expect(new Set(seen.map((o) => o.family)).size).toBe(seen.length);
    }
    expect(run(() => true)).toHaveLength(PLACEMENT_MIN);
  });
  it("moves bands up after correct answers and down after misses", () => {
    expect(run(() => true).filter((o) => o.strand === "x").map((o) => o.band)).toEqual([2, 3, 3, 3]);
    expect(run(() => false).filter((o) => o.strand === "x").map((o) => o.band).slice(0, 2)).toEqual([2, 1]);
  });
  it("leaves missing evidence unknown", () => {
    expect(estimateBand("x", [])).toMatchObject({ band: null, confidence: "unknown", observations: 0 });
    expect(estimateBand("x", run(() => false).filter((o) => o.strand === "x")).band).toBeNull();
  });
});

describe("routing, signals and publishing", () => {
  const validated = new Set<string>();
  it("queues the earliest unmet blocking skill, then the goal", () => {
    const evidence = [{ skillId: "ratio-describe", correct: true }, { skillId: "ratio-scale", correct: false }];
    expect(routeToGoal("unit-rate", release.skills, validated, evidence)).toEqual({ skillId: "ratio-scale", queuedPrerequisite: true, skippedByProbe: ["ratio-describe"] });
    expect(routeToGoal("unit-rate", release.skills, new Set(["ratio-scale"]), evidence).skillId).toBe("unit-rate");
    expect(routeToGoal("unit-rate", release.skills, validated, []).skillId).toBe("ratio-describe");
  });
  it("flags three consecutive errors and ignores a repeated request", () => {
    let state = { count: 0, requestIds: [] as string[] };
    const flagged: boolean[] = [];
    for (const [id, correct] of [["a", false], ["b", false], ["b", false], ["c", false]] as const) {
      const next = recordPracticeAnswer(state, id, correct);
      flagged.push(next.flag);
      state = next;
    }
    expect(flagged).toEqual([false, false, false, true]);
    expect(recordPracticeAnswer(state, "d", true)).toMatchObject({ count: 0, flag: false });
  });
  it("separates idle, offline and not started", () => {
    const now = 1_000_000_000;
    const at = (seen: number, active: number) => presenceOf({ lessonOpen: true, lastSeenAt: now - seen * 1000, lastActivityAt: now - active * 1000 }, now);
    expect([at(5, 119), at(5, 120), at(100, 100), at(3000, 3000)]).toEqual(["working", "idle", "offline", "not_started"]);
    expect(presenceOf({ lessonOpen: false, lastSeenAt: now, lastActivityAt: now }, now)).toBe("not_started");
  });
  it("refuses cyclic graphs and thin pools", () => {
    expect(findCycle([{ id: "a", prerequisites: ["b"] }, { id: "b", prerequisites: ["a"] }])).toEqual(["a", "b", "a"]);
    const thin = { ...release, items: release.items.filter((i) => i.form !== "C") };
    expect(validateRelease(thin).find((r) => r.check.startsWith("Independent"))?.passed).toBe(false);
  });
});
