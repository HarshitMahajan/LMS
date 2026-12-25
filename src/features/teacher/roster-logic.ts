import type { Flag, RosterRow } from "@/domain/contracts";
import type { Presence } from "@/domain/enums";

export type RosterSort = "attention" | "name" | "activity";
export const NO_GOAL = "__none__";
export interface RosterFilters { search: string; presence: Presence | "all"; goal: string; sort: RosterSort }

const PRESENCE_RANK: Record<Presence, number> = { idle: 0, offline: 1, not_started: 2, working: 3 };
const byName = (a: RosterRow, b: RosterRow) => a.name.localeCompare(b.name);
const SORTS: Record<RosterSort, (a: RosterRow, b: RosterRow) => number> = {
  attention: (a, b) => b.openFlags - a.openFlags || PRESENCE_RANK[a.presence] - PRESENCE_RANK[b.presence] || byName(a, b),
  name: byName,
  activity: (a, b) => (b.lastActivityAt ?? "").localeCompare(a.lastActivityAt ?? "") || byName(a, b),
};

export function filterRoster(rows: RosterRow[], { search, presence, goal, sort }: RosterFilters) {
  const q = search.trim().toLowerCase();
  return rows
    .filter((r) => !q || r.name.toLowerCase().includes(q))
    .filter((r) => presence === "all" || r.presence === presence)
    .filter((r) => goal === "all" || (goal === NO_GOAL ? r.goalTitle === null : r.goalTitle === goal))
    .sort(SORTS[sort]);
}

/** Unacknowledged first, then the most recent signal. */
export const sortFlags = (flags: Flag[]) =>
  [...flags].sort((a, b) => Number(a.status !== "open") - Number(b.status !== "open") || b.lastSignalAt.localeCompare(a.lastSignalAt));
