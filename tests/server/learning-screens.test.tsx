/** Renders the student and teacher screens with real API responses. Catches a screen that breaks on real data; it is not a visual check. */
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as assignRoute from "@/app/api/classes/[id]/assignments/route";
import * as reportRoute from "@/app/api/classes/[id]/report/route";
import * as classRoute from "@/app/api/classes/[id]/route";
import * as learnerRoute from "@/app/api/classes/[id]/students/[studentId]/route";
import * as progressRoute from "@/app/api/students/me/progress/route";
import type { ClassDetail, LearnerDetail, Session } from "@/domain/contracts";
import { ProgressScreen } from "@/features/student/progress";
import { SessionScreen } from "@/features/student/session/session-screen";
import { TodayScreen } from "@/features/student/today";
import { AssignView } from "@/features/teacher/assign-form";
import { ClassOverview } from "@/features/teacher/class-overview";
import { LearnerDetailView } from "@/features/teacher/learner-detail";
import { LearnerSummary } from "@/features/teacher/learner-summary";
import { ReportsView } from "@/features/teacher/reports-view";
import { release } from "@/server/curriculum/release";
import { call, requestId, resetDemo, signIn, student } from "./helpers";

const store = vi.hoisted(() => ({ data: {} as Record<string, unknown> }));
vi.mock("@/lib/use-query", () => ({
  useQuery: (key: string) => {
    const hit = Object.keys(store.data).find((prefix) => key.startsWith(prefix));
    return { data: hit && store.data[hit], error: undefined, loading: !hit, stale: false, refetch: async () => {}, setData: () => {} };
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), usePathname: () => "/" }));

const CLASS = { id: "cls-math6" };
const show = (element: ReactElement, data: Record<string, unknown>) => {
  store.data = data;
  return renderToStaticMarkup(element);
};

beforeEach(async () => {
  await resetDemo();
});

describe("teacher screens", () => {
  it("shows the learner page with every strand, check and open assignment, and leaves private text off the summary", async () => {
    const teacher = await signIn("usr-teacher");
    const roster = (await call<ClassDetail, { id: string }>(classRoute.GET, { cookie: teacher, params: CLASS })).data;
    const reason = "Seen solving these in the workbook";
    const target = roster.roster[0].studentId;
    const skill = release.skills.find((s) => s.prerequisites.length)!;
    await call(assignRoute.POST, { cookie: teacher, params: CLASS, body: { idempotencyKey: requestId(), type: "skill", skillId: skill.id, studentIds: [target], overrideReason: reason } });
    const load = async (query = "") => (await call<LearnerDetail, { id: string; studentId: string }>(learnerRoute.GET, { cookie: teacher, params: { ...CLASS, studentId: target }, query })).data;

    const page = show(<LearnerDetailView classId={CLASS.id} studentId={target} />, { learner: await load() });
    for (const text of ["Open assignments", "Check history", "Recent practice answers", "Skill evidence", "Suggested start", reason]) expect(page).toContain(text);
    for (const strand of new Set(release.skills.map((s) => s.strand))) expect(page.toLowerCase()).toContain(`aria-label="${strand}"`);

    const summary = show(<LearnerSummary classId={CLASS.id} studentId={target} />, { summary: await load("?view=summary") });
    expect(summary).toContain("Learner summary");
    expect(summary).not.toContain(reason);
    expect(summary).not.toContain("Lesson chat");
  });

  it("shows the class, the assign form and the report", async () => {
    const teacher = await signIn("usr-teacher");
    const get = async (route: { GET: unknown }, query?: string) =>
      (await call<never, { id: string }>(route.GET as Parameters<typeof call<never, { id: string }>>[0], { cookie: teacher, params: CLASS, query })).data;
    const detail = await get(classRoute);
    expect(show(<ClassOverview classId={CLASS.id} />, { class: detail })).toContain("Sign-in cards");

    const form = show(<AssignView classId={CLASS.id} preset={{ type: "skill", startHere: true, studentIds: [] }} />, { "class:": detail, "assignments:": await get(assignRoute) });
    expect(form).toContain("Only staff can read this");
    for (const s of release.skills) expect(form).toContain(s.standard);

    const report = show(<ReportsView classId={CLASS.id} />, { "report:": await get(reportRoute, "?preset=last_4_weeks") });
    for (const text of ["Placement activation", "Weekly participation", "Absent and missing data", "By week", "America/", "part=summary", "Roster change"]) expect(report).toContain(text);
  });
});

describe("student screens", () => {
  it("shows Today and progress grouped by strand", async () => {
    const cookie = await signIn("stu-ana");
    const me = student(cookie);
    expect(show(<TodayScreen />, { today: await me.today() })).toContain("Today");
    const progress = show(<ProgressScreen />, { progress: (await call(progressRoute.GET, { cookie })).data });
    expect(progress).toMatch(/skills? not started yet/);
    expect(progress).not.toMatch(/Last score \d+\/\d+/);
  });

  it("applies large text, offers a break half way and never calls an unsent check submitted", () => {
    const items = [1, 2].map((n) => ({ id: `i${n}`, prompt: `What is ${n}/4 of 8?`, responseType: "whole_number" as const }));
    const session: Session = {
      id: "s", phase: "check", revision: 1, skill: null, objective: null, lesson: null, item: null, items, answers: { i1: "2" }, position: 1, total: 2,
      tutorAllowed: false, transcript: [], accommodations: ["Large text", "Extended breaks"], result: null,
    };
    const page = show(<SessionScreen id="s" />, { "session:": session });
    expect(page).toContain("zoom:1.25");
    expect(page).toContain("Take a break");
    expect(page).toContain("two fourths");
    expect(page).toContain('aria-hidden="true"');
    expect(show(<SessionScreen id="s" />, { "session:": { ...session, accommodations: [] } })).not.toMatch(/zoom:1\.25|Take a break/);
  });

  it("does not offer a check when none is left", () => {
    const session: Session = {
      id: "s", phase: "practice", revision: 1, skill: null, objective: null, lesson: null, item: null, items: [], answers: {}, position: 5, total: 5,
      tutorAllowed: true, transcript: [], checkAvailable: false, result: null,
    };
    const page = show(<SessionScreen id="s" />, { "session:": session });
    expect(page).toContain("already used every check");
    expect(page).not.toContain("Start independent check");
    expect(show(<SessionScreen id="s" />, { "session:": { ...session, checkAvailable: true } })).toContain("Start independent check");
  });
});
