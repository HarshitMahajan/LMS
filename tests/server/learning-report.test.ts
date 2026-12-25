/** Report definitions on a small class with known activity, at a fixed time in the school's zone. */
import { beforeEach, describe, expect, it } from "vitest";
import * as csvRoute from "@/app/api/classes/[id]/report.csv/route";
import * as reportRoute from "@/app/api/classes/[id]/report/route";
import type { Report } from "@/domain/contracts";
import { reportMetrics } from "@/domain/rules/reporting";
import { release } from "@/server/curriculum/release";
import { buildReport, csvCell, reportCsv, reportSummaryCsv, resolveRange } from "@/server/services/report";
import { createMemoryRepository } from "@/server/store/memory";
import type { Repository } from "@/server/store/repository";
import type { ClassRoom, SessionRecord } from "@/server/store/types";
import { call, resetDemo, signIn } from "./helpers";

const ZONE = "America/Chicago";
const SKILL = release.skills[0].id;
/** Wednesday 2026-03-18, noon in Chicago. */
const NOW = new Date("2026-03-18T17:00:00Z");
const room: ClassRoom = { id: "c1", schoolId: "s1", name: "=Math", grade: 6, period: "1", teacherIds: ["t1"], version: 1, joinCode: null, archivedAt: null };
const user = (id: string, active = true) =>
  ({ id, schoolId: "s1", name: id, role: "student" as const, email: null, grade: 6, externalId: null, active, accommodations: [] });
const stay = (studentId: string, startedAt = "2026-02-01T12:00:00Z", endedAt: string | null = null, n = 1) =>
  ({ id: `e-${studentId}-${n}`, classId: "c1", studentId, startedAt, endedAt });
let serial = 0;
const sitting = (studentId: string, startAt: string, minutes = 10) =>
  ({ id: `a${++serial}`, studentId, classId: "c1", startAt, endAt: new Date(Date.parse(startAt) + minutes * 60_000).toISOString() });
const event = (studentId: string, type: string, at: string) => ({ id: `ev${++serial}`, studentId, classId: "c1", at, type, label: "", detail: "" });
const result = (studentId: string, kind: "skill" | "retention", outcome: "validated" | "retained" | "review_due", submittedAt: string): SessionRecord => ({
  id: `s${++serial}`, studentId, classId: "c1", assignmentId: null, kind, phase: "result", skillId: SKILL, goalSkillId: SKILL, routeReason: null, queuedPrerequisite: false,
  itemIds: [], form: null, index: 0, tries: 0, practiceTotal: 0, answers: {}, unsure: [], observations: [], total: 3, revision: 1, requests: {}, hintsServed: {},
  result: { score: 3, total: 3, outcome, headline: "", detail: "", policyVersion: "p", submittedAt, review: [] },
  closed: true, nextSessionId: null, releaseId: release.id, policyVersion: "p", accommodations: [], createdAt: submittedAt, updatedAt: submittedAt,
});

function school(): Repository {
  return createMemoryRepository(() => ({
    schools: [{ id: "s1", name: "S", timeZone: ZONE }],
    classes: [room],
    users: [{ ...user("t1"), role: "teacher" as const, grade: null }, user("amy"), user("bo"), user("cy"), user("dee"), user("eli"), user("fay", false)],
    enrollments: [
      stay("amy"), stay("bo"), stay("cy", "2026-03-10T12:00:00Z"), stay("fay"),
      // Dee left on March 11. Eli left and came back.
      stay("dee", undefined, "2026-03-11T15:00:00Z"), stay("eli", undefined, "2026-02-20T15:00:00Z"), stay("eli", "2026-03-01T15:00:00Z", null, 2),
    ],
    activity: [
      // Amy has two real sessions in the week of March 9: Sunday 23:30 in Chicago is already Monday in UTC.
      sitting("amy", "2026-03-10T15:00:00Z"), sitting("amy", "2026-03-16T04:30:00Z"),
      // Bo has one long and one short session in that week, then another in the next.
      sitting("bo", "2026-03-10T15:00:00Z", 20), sitting("bo", "2026-03-12T15:00:00Z", 5), sitting("bo", "2026-03-16T15:00:00Z", 12),
      sitting("eli", "2026-03-03T15:00:00Z"), sitting("eli", "2026-03-05T15:00:00Z"),
      sitting("dee", "2026-03-10T15:00:00Z"),
    ],
    events: [
      event("amy", "placement_completed", "2026-03-10T15:05:00Z"), event("eli", "placement_completed", "2026-03-17T15:05:00Z"),
      event("amy", "mastery_validated", "2026-03-10T15:08:00Z"), event("bo", "mastery_revalidated", "2026-03-10T15:08:00Z"),
    ],
    sessions: [
      result("amy", "skill", "validated", "2026-02-25T15:00:00Z"), result("amy", "retention", "retained", "2026-03-10T15:06:00Z"),
      result("bo", "skill", "validated", "2026-02-10T15:00:00Z"), result("bo", "retention", "retained", "2026-03-10T15:06:00Z"),
      result("eli", "skill", "validated", "2026-03-02T15:00:00Z"), result("eli", "retention", "review_due", "2026-03-12T15:06:00Z"),
    ],
    skillStates: [{
      id: `cy:${SKILL}`, studentId: "cy", skillId: SKILL, status: "validated", validatedAt: "2026-03-05T15:00:00Z", retentionDueAt: "2026-03-12T15:00:00Z",
      retentionClosesAt: "2026-03-19T15:00:00Z", retainedAt: null, lastScore: "5/5", failedChecks: 0,
    }],
  }));
}
const RANGE = { from: "2026-03-02", to: "2026-03-18" };
const build = (range: Parameters<typeof buildReport>[2] = RANGE, repository = school()) => repository.transaction((db) => buildReport(db, room, range, NOW));

describe("class report", () => {
  it("measures participation per school week and shows the latest complete one", async () => {
    const report = await build();
    // Dee counts in the first week and leaves in the second, when Cy joins.
    expect(report.weeks.map((w) => [w.start, w.complete, w.eligible, w.participated, w.progressed, w.absent])).toEqual([
      ["2026-03-02", true, 4, 1, 0, 3], ["2026-03-09", true, 4, 1, 1, 2], ["2026-03-16", false, 4, 0, 0, 3],
    ]);
    expect(report.participation).toEqual({ weekStart: "2026-03-09", weekEnd: "2026-03-15", count: 1, eligible: 4, rate: 0.25, complete: true });
    expect(report.rows.find((r) => r.name === "amy")).toMatchObject({ sessions: 2, qualifyingWeeks: 1 });
    expect(report.rows.find((r) => r.name === "bo")).toMatchObject({ sessions: 3, qualifyingWeeks: 0 });
  });

  it("counts placement by the second session and keeps later finishes apart", async () => {
    expect((await build()).placement).toEqual({ count: 1, rate: 0.25, finished: 2 });
    expect((await build({ from: "2026-03-02", to: "2026-03-08" })).placement.finished).toBe(0);
  });

  it("counts first-time mastery only and separates late follow-ups", async () => {
    const report = await build();
    expect(report.validatedProgress).toEqual({ count: 1, rate: 0.25 });
    // Amy on day 13 and Eli on day 10 are in the window, Bo on day 28 is late, Cy's is open.
    expect(report.retention).toEqual({ passed: 1, completed: 2, late: 1, due: 4 });
  });

  it("keeps absence, roster changes and missing data in separate fields", async () => {
    const report = await build();
    expect(report.eligible).toBe(4);
    expect(report.gaps).toEqual({ noActivity: 1, placementMissing: 2, followUpsOpen: 1, joinedLate: 1, leftClass: 1, deactivated: 1, notAuthorized: 0 });
    const row = (name: string) => report.rows.find((r) => r.name === name)!;
    expect(row("cy")).toMatchObject({ absence: "No activity in this range", rosterChange: "Joined on 2026-03-10", missing: "Placement not finished; 1 follow-up due and not completed" });
    expect(row("dee")).toMatchObject({ eligible: false, rosterChange: "Left the class on 2026-03-11", absence: null });
    expect(report.rows.filter((r) => r.name === "eli")).toEqual([expect.objectContaining({ eligible: true, rosterChange: null })]);
  });

  it("takes a student with withdrawn consent out of the denominator", async () => {
    const repository = school();
    await repository.transaction((db) => db.authorizations.put({
      id: "z1", schoolId: "s1", kind: "guardian_consent", subjectUserId: "bo", grantedByName: "Parent", documentRef: null,
      grantedAt: "2026-01-01T00:00:00Z", expiresAt: null, revokedAt: "2026-03-01T00:00:00Z",
    }));
    const report = await build(RANGE, repository);
    expect([report.eligible, report.gaps.notAuthorized]).toEqual([3, 1]);
  });

  it("resolves presets in the school's zone", () => {
    // 03:00 UTC on Monday is still Sunday evening in Chicago.
    expect(resolveRange({ preset: "this_week" }, ZONE, new Date("2026-03-16T03:00:00Z"))).toEqual({ from: "2026-03-09", to: "2026-03-15" });
    expect(resolveRange({ preset: "last_4_weeks" }, ZONE, NOW)).toEqual({ from: "2026-02-16", to: "2026-03-15" });
    expect(resolveRange({ preset: "school_year" }, ZONE, NOW)).toEqual({ from: "2025-08-01", to: "2026-03-18" });
    expect(() => resolveRange({ preset: "constructor" }, ZONE, NOW)).toThrow("not available");
  });

  it("writes the same totals to the totals CSV and quotes formulas", async () => {
    const report = await build();
    const cells = reportSummaryCsv(report).trim().split("\r\n").map((line) => [...line.matchAll(/"((?:[^"]|"")*)"/g)].map((m) => m[1]));
    for (const m of reportMetrics(report)) {
      const row = cells.find((c) => c[5] === m.key && c[4] === "measure")!;
      expect(row.slice(6, 9)).toEqual([String(m.count), String(m.of), m.percent ?? ""]);
    }
    expect(cells.filter((c) => c[5] === "weekly_participation" && c[4].startsWith("week "))).toHaveLength(report.weeks.length);
    expect(reportCsv(report)).toContain(`"'=Math"`);
    for (const value of ["=1", " =1", "\t=1", "+1", "-1", "@a", "\uFF1D1", "\n=1"]) expect(csvCell(value).startsWith(`"'`), value).toBe(true);
    expect(csvCell("Ana-Maria")).toBe(`"Ana-Maria"`);
  });
});

describe("report routes", () => {
  const params = { id: "cls-math6" };
  beforeEach(async () => {
    await resetDemo();
  });

  it("answers presets with exact dates that reproduce the same report and both files", async () => {
    const cookie = await signIn("usr-teacher");
    const get = async (query: string) => (await call<Report, { id: string }>(reportRoute.GET, { cookie, params, query })).data;
    const file = async (query: string) => (await call<string, { id: string }>(csvRoute.GET, { cookie, params, query })).data;
    const report = await get("?preset=last_28_days");
    const query = `?from=${report.from}&to=${report.to}`;
    expect(await get(query)).toEqual(report);
    expect(await file(query)).toBe(reportCsv(report));
    expect(await file(`${query}&part=summary`)).toBe(reportSummaryCsv(report));
    expect((await call(reportRoute.GET, { cookie, params, query: "?preset=forever" })).status).toBe(400);
  });

  it("checks access again on every download", async () => {
    const query = "?part=summary";
    expect((await call(csvRoute.GET, { cookie: await signIn("usr-teacher-2"), params, query })).status).toBe(403);
    expect((await call(csvRoute.GET, { cookie: await signIn("stu-ana"), params, query })).status).toBe(403);
    expect((await call(csvRoute.GET, { params, query })).status).toBe(401);
    expect((await call(csvRoute.GET, { cookie: await signIn("usr-admin"), params, query })).status).toBe(200);
  });
});
