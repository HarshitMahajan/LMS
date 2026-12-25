import { describe, expect, it } from "vitest";
import type { RosterRow } from "@/domain/contracts";
import { filterRoster, NO_GOAL, type RosterFilters } from "./roster-logic";

const row = (name: string, extra: Partial<RosterRow> = {}): RosterRow => ({
  studentId: name, name, grade: 6, presence: "working", phase: null, skillTitle: null, goalTitle: null,
  lastActivityAt: null, openFlags: 0, validatedCount: 0, activeMinutesThisWeek: 0, ...extra,
});
const rows = [row("Ana"), row("Ben", { presence: "idle", goalTitle: "Unit rates" }), row("Cal", { openFlags: 1 })];
const base: RosterFilters = { search: "", presence: "all", goal: "all", sort: "attention" };
const names = (f: Partial<RosterFilters>) => filterRoster(rows, { ...base, ...f }).map((r) => r.name);

describe("filterRoster", () => {
  it("puts flagged students first, then idle", () => expect(names({})).toEqual(["Cal", "Ben", "Ana"]));
  it("filters by search, presence and goal", () => {
    expect(names({ search: " an " })).toEqual(["Ana"]);
    expect(names({ presence: "idle" })).toEqual(["Ben"]);
    expect(names({ goal: "Unit rates" })).toEqual(["Ben"]);
    expect(names({ goal: NO_GOAL, sort: "name" })).toEqual(["Ana", "Cal"]);
  });
});
