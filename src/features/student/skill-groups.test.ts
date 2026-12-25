import { describe, expect, it } from "vitest";
import { byStrand, followUpText } from "./skill-groups";

const NOW = Date.parse("2026-03-10T12:00:00Z");

describe("skill groups", () => {
  it("keeps the curriculum order of strands and skills", () => {
    const rows = [{ s: "b", n: 1 }, { s: "a", n: 2 }, { s: "b", n: 3 }];
    expect(byStrand(rows, (r) => r.s).map((g) => [g.label, g.rows.map((r) => r.n)])).toEqual([["B", [1, 3]], ["A", [2]]]);
  });
  it("describes the follow-up window before, during and after", () => {
    const row = (from: string, to: string) => ({ retentionDueAt: `${from}T12:00:00Z`, retentionClosesAt: `${to}T12:00:00Z` });
    expect(followUpText(row("2026-03-12", "2026-03-19"), NOW)).toBe("Follow-up opens Mar 12, best done by Mar 19");
    expect(followUpText(row("2026-03-09", "2026-03-16"), NOW)).toBe("Follow-up is open now, best done by Mar 16");
    expect(followUpText(row("2026-03-01", "2026-03-08"), NOW)).toContain("was due by Mar 8");
    expect(followUpText({ retentionDueAt: null }, NOW)).toBeNull();
  });
});
