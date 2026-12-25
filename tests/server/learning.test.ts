/** Student path rules and teacher actions: probe, review, honest results, pinned conditions, assignments, class archive. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as changeRoute from "@/app/api/classes/[id]/assignments/change/route";
import * as assignRoute from "@/app/api/classes/[id]/assignments/route";
import * as csvRoute from "@/app/api/classes/[id]/report.csv/route";
import * as classRoute from "@/app/api/classes/[id]/route";
import * as streamRoute from "@/app/api/classes/[id]/stream/route";
import * as learnerRoute from "@/app/api/classes/[id]/students/[studentId]/route";
import * as classesRoute from "@/app/api/classes/route";
import * as progressRoute from "@/app/api/students/me/progress/route";
import type { AssignResult, AssignmentRow, LearnerDetail, Progress, Session } from "@/domain/contracts";
import { getItem, release, skillItems } from "@/server/curriculum/release";
import { classDetail, groups, listClasses } from "@/server/services/teacher";
import { getRepository } from "@/server/store";
import type { Database } from "@/server/store/repository";
import { call, requestId, resetDemo, signIn, student } from "./helpers";
import { contracts } from "./schemas";

const CLASS = { id: "cls-math6" };
const DAY = 86_400_000;
const tx = <T>(fn: (db: Database) => Promise<T>) => getRepository().transaction(fn);
const assign = (cookie: string, body: object) =>
  call<AssignResult & { error?: string }, { id: string }>(assignRoute.POST, { cookie, params: CLASS, body: { idempotencyKey: requestId(), type: "skill", ...body } });
const openList = async (cookie: string) => (await call<AssignmentRow[], { id: string }>(assignRoute.GET, { cookie, params: CLASS })).data;
const change = (cookie: string, body: object, params = CLASS) => call<{ changed: number; error?: string }, { id: string }>(changeRoute.POST, { cookie, params, body });
const learner = async (cookie: string, studentId: string, query = "") =>
  (await call<LearnerDetail, { id: string; studentId: string }>(learnerRoute.GET, { cookie, params: { ...CLASS, studentId }, query })).data;

type Student = ReturnType<typeof student>;
/** From a lesson or review to a submitted check. */
async function takeCheck(me: Student, sessionId: string, correct: number): Promise<Session> {
  let session = await me.session(sessionId);
  if (session.phase === "instruction" || session.phase === "corrective") session = await me.advance(session.id);
  session = await me.advance((await me.practise(session)).id);
  expect(session.phase).toBe("check");
  return me.submit((await me.answer(session, correct)).id);
}
async function cancelPlacement(teacher: string, studentId: string) {
  const placement = (await openList(teacher)).find((a) => a.studentId === studentId && a.type === "placement")!;
  expect((await change(teacher, { assignmentIds: [placement.id], action: "cancel" })).data.changed).toBe(1);
}

beforeEach(async () => {
  await resetDemo();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("prerequisite probe", () => {
  it("asks a few questions when nothing is known, sets the route and validates nothing", async () => {
    const teacher = await signIn("usr-teacher");
    const hugo = student(await signIn("stu-hugo"));
    await cancelPlacement(teacher, "stu-hugo");
    const today = await hugo.today();
    expect(today).toMatchObject({ phase: "placement", state: "placement_new", goalSkill: { id: "unit-rate" } });
    let session = await hugo.session(today.sessionId!);
    expect(session).toMatchObject({ probe: true, tutorAllowed: false });
    while (session.phase === "placement") {
      const result = await hugo.respond(session, session.item!.id, getItem(session.item!.id)!.answer);
      expect(result.feedback).toBeNull();
      session = result.session;
    }
    expect(session.result!.total).toBeLessThanOrEqual(6);
    expect(session.result).toMatchObject({ outcome: "placed" });

    const seen = await learner(teacher, "stu-hugo");
    expect(seen.skills.filter((s) => s.validatedAt)).toHaveLength(0);
    expect(seen.placement.every((p) => p.band === null && p.confidence === "unknown")).toBe(true);
    expect(seen.timeline.some((e) => e.type === "probe_completed")).toBe(true);
  });

  it("sends the student to the skill that was missed twice", async () => {
    const teacher = await signIn("usr-teacher");
    const hugo = student(await signIn("stu-hugo"));
    await cancelPlacement(teacher, "stu-hugo");
    let session = await hugo.session((await hugo.today()).sessionId!);
    const first = getItem(session.item!.id)!.skillId;
    while (session.phase === "placement") session = (await hugo.respondRaw(session, session.item!.id, "", { unsure: true })).data.session;
    expect(session.result!.total).toBe(2);
    expect(await hugo.advance(session.id)).toMatchObject({ phase: "instruction", skill: { id: first } });
  });
});

describe("assignments", () => {
  it("keeps the original goal behind a prerequisite and does not restart the lesson", async () => {
    const teacher = await signIn("usr-teacher");
    const grace = student(await signIn("stu-grace"));
    const before = await grace.today();
    expect(before).toMatchObject({ skill: { id: "ratio-scale" }, goalSkill: { id: "unit-rate" } });
    const done = await assign(teacher, { skillId: "ratio-scale", studentIds: ["stu-grace"] });
    expect(done.data).toMatchObject({ assigned: 1, notes: [expect.stringContaining("returns to the current goal")] });
    const after = await grace.today();
    expect(after).toMatchObject({ sessionId: before.sessionId, goalSkill: { id: "ratio-scale" } });
    const result = await takeCheck(grace, after.sessionId!, 5);
    expect(result.result!.outcome).toBe("validated");
    await grace.advance(result.id);
    expect((await openList(teacher)).filter((a) => a.studentId === "stu-grace").map((a) => a.skill?.id)).toEqual(["unit-rate"]);
    expect((await grace.today()).goalSkill!.id).toBe("unit-rate");
  });

  it("records an override for staff only and never grants mastery", async () => {
    const teacher = await signIn("usr-teacher");
    const grace = await signIn("stu-grace");
    const hugo = await signIn("stu-hugo");
    const secret = "Reads below grade level, keep private";
    expect((await assign(teacher, { skillId: "unit-rate", studentIds: ["stu-grace", "stu-hugo"], overrideReason: secret })).data.assigned).toBe(2);
    const today = await student(grace).today();
    expect(today).toMatchObject({ skill: { id: "unit-rate" }, queuedPrerequisite: false });
    const session = await student(grace).session(today.sessionId!);
    const progress = await call<Progress>(progressRoute.GET, { cookie: grace });
    expect(JSON.stringify([today, session, progress.data, await student(hugo).today()])).not.toContain("private");
    const seen = await learner(teacher, "stu-grace");
    expect(seen.overrideReason).toBe(secret);
    expect(seen.pathReason).not.toContain("private");
    expect(JSON.stringify(seen.timeline)).not.toContain("private");
    expect(seen.skills.find((s) => s.skill.id === "ratio-scale")!.validatedAt).toBeNull();
    expect(JSON.stringify(await learner(teacher, "stu-grace", "?view=summary"))).not.toContain("private");
  });

  it("changes a due date, cancels, and refuses past dates, other classes and other roles", async () => {
    const teacher = await signIn("usr-teacher");
    const mine = (await openList(teacher)).find((a) => a.studentId === "stu-ana")!;
    const next = new Date(Date.now() + 5 * DAY).toISOString().slice(0, 10);
    expect((await change(teacher, { assignmentIds: [mine.id], action: "due_date", dueDate: next })).data.changed).toBe(1);
    expect(await student(await signIn("stu-ana")).today()).toMatchObject({ dueDate: next });
    for (const dueDate of ["2020-01-01", "2026-02-31", "soon"]) {
      expect((await change(teacher, { assignmentIds: [mine.id], action: "due_date", dueDate })).status).toBe(400);
    }
    expect((await assign(teacher, { skillId: "unit-rate", studentIds: ["stu-ana"], dueDate: "2020-01-01" })).status).toBe(400);

    const other = await signIn("usr-teacher-2");
    const body = { assignmentIds: [mine.id], action: "cancel" };
    expect((await change(other, body)).status).toBe(403);
    expect((await change(other, body, { id: "cls-math7" })).status).toBe(404);
    expect((await change(await signIn("usr-admin"), body)).status).toBe(403);
    expect((await change(await signIn("stu-ana"), body)).status).toBe(403);
    expect((await call(assignRoute.GET, { cookie: other, params: CLASS })).status).toBe(403);

    expect((await change(teacher, body)).data.changed).toBe(1);
    expect((await change(teacher, body)).data.changed).toBe(0);
    expect((await student(await signIn("stu-ana")).today()).sessionId).toBeNull();
    expect((await learner(teacher, "stu-ana")).recentAnswers!.length).toBeGreaterThan(0);
  });

  it("says so when a student already validated the skill, and lets a reason set a review", async () => {
    const teacher = await signIn("usr-teacher");
    const farid = student(await signIn("stu-farid"));
    const lesson = (await farid.today()).skill!.id;
    const done = await assign(teacher, { skillId: "unit-rate", studentIds: ["stu-farid"] });
    expect(done.data).toMatchObject({ assigned: 0, notes: [expect.stringContaining("already validated")] });
    expect((await farid.today()).skill!.id).toBe(lesson);
    const before = (await learner(teacher, "stu-farid")).skills.find((s) => s.skill.id === "unit-rate")!;
    await assign(teacher, { skillId: "unit-rate", studentIds: ["stu-farid"], overrideReason: "Review before the unit test" });
    const today = await farid.today();
    expect(today).toMatchObject({ state: "corrective", skill: { id: "unit-rate" } });
    const result = await takeCheck(farid, today.sessionId!, 4);
    expect(result.result!.outcome).toBe("validated");
    // The follow-up questions for this skill were used already, so none is promised.
    expect(result.result!.detail).not.toContain("follow-up opens");
    const after = await learner(teacher, "stu-farid");
    expect(after.skills.find((s) => s.skill.id === "unit-rate")!.validatedAt).toBe(before.validatedAt);
    expect(after.timeline.filter((e) => e.type === "mastery_revalidated")).toHaveLength(1);
    expect((await openList(teacher)).some((a) => a.studentId === "stu-farid" && a.skill?.id === "unit-rate")).toBe(false);
  });
});

describe("checks and follow-ups", () => {
  it("names a prerequisite after two failed checks and never promises a check that does not exist", async () => {
    const teacher = await signIn("usr-teacher");
    const sam = student(await signIn("stu-sam"));
    const second = await takeCheck(sam, (await sam.today()).sessionId!, 1);
    expect(second.result!.detail).toContain("then a new check with different questions");
    const flag = (await learner(teacher, "stu-sam")).flags.find((f) => f.type === "repeated_check_failure")!;
    expect(flag.suggestedSkill).toBeTruthy();
    expect(flag.reason).toContain(flag.suggestedSkill!.title);

    const third = await takeCheck(sam, (await sam.advance(second.id)).id, 1);
    expect(third.result!.detail).toContain("used every check");
    expect(third.result!.detail).not.toContain("then a new check");
    let session = await sam.advance((await sam.advance(third.id)).id);
    session = await sam.practise(session);
    expect(session).toMatchObject({ item: null, checkAvailable: false });
    expect((await sam.advance(session.id)).phase).toBe("complete");
    expect((await sam.today()).reason).toContain("Your teacher will check in");
  });

  it("reviews a missed follow-up before the waiting lesson, resumes it, and keeps the first validation", async () => {
    const teacher = await signIn("usr-teacher");
    const farid = student(await signIn("stu-farid"));
    const lesson = await farid.today();
    const skillId = "ratio-describe";
    // Makes this skill's follow-up due and unanswered.
    await tx(async (db) => {
      const state = (await db.skillStates.get(`stu-farid:${skillId}`))!;
      await db.skillStates.put({ ...state, status: "validated", retentionDueAt: new Date(Date.now() - DAY).toISOString() });
      for (const s of await db.sessions.list({ studentId: "stu-farid", skillId, kind: "retention" })) await db.sessions.delete(s.id);
      for (const r of await db.responses.list({ studentId: "stu-farid", skillId, phase: "retention" })) await db.responses.delete(r.id);
    });
    const skill = async () => (await learner(teacher, "stu-farid")).skills.find((s) => s.skill.id === skillId)!;
    const first = (await skill()).validatedAt;
    const due = await farid.today();
    expect(due).toMatchObject({ state: "retention_due", skill: { id: skillId } });
    const missed = await farid.submit((await farid.answer(await farid.session(due.sessionId!), 1)).id);
    expect(missed.result!.outcome).toBe("review_due");
    const review = await farid.advance(missed.id);
    expect(review).toMatchObject({ phase: "corrective", skill: { id: skillId } });
    const failed = await takeCheck(farid, review.id, 2);
    expect(await skill()).toMatchObject({ status: "review_due", validatedAt: first });
    expect((await farid.advance(failed.id)).id).toBe(lesson.sessionId);
  });

  it("carries one lesson over to a new assignment when a review of the same skill is open beside it", async () => {
    const teacher = await signIn("usr-teacher");
    const farid = student(await signIn("stu-farid"));
    const lesson = (await farid.today()).sessionId!;
    const skillId = await tx(async (db) => {
      const open = (await db.sessions.get(lesson))!;
      await db.sessions.put({ ...open, id: "ses-review", assignmentId: null, phase: "corrective", index: 0, tries: 0, answers: {}, updatedAt: new Date().toISOString() });
      return open.skillId!;
    });
    const result = await assign(teacher, { skillId, studentIds: ["stu-farid"], overrideReason: "Start here" });
    expect(result.status, result.data.error).toBe(200);
    const sessions = await tx((db) => db.sessions.list({ studentId: "stu-farid", skillId }));
    expect(sessions.filter((s) => s.assignmentId?.startsWith(`${result.data.assignmentId}:`)).map((s) => s.id)).toEqual(["ses-review"]);
    expect(sessions.find((s) => s.id === lesson)).toMatchObject({ closed: true });
    expect((await farid.today()).sessionId).toBe("ses-review");
  });

  it("pins accommodations when the form starts and shows them with the result", async () => {
    const teacher = await signIn("usr-teacher");
    const sam = student(await signIn("stu-sam"));
    const set = (accommodations: string[]) => tx(async (db) => db.users.put({ ...(await db.users.get("stu-sam"))!, accommodations }));
    await set(["Large text"]);
    let session = await sam.advance((await sam.today()).sessionId!);
    session = await sam.advance((await sam.practise(session)).id);
    expect(session).toMatchObject({ phase: "check", accommodations: ["Large text"] });
    await set([]);
    const done = await sam.submit((await sam.answer(session, 5)).id);
    const check = (await learner(teacher, "stu-sam")).checks!.find((c) => c.id === done.id)!;
    expect(check).toMatchObject({ kind: "check", score: 5, total: 5, outcome: "validated", accommodations: ["Large text"], policyVersion: done.result!.policyVersion });
    expect(check.form).toMatch(/^[ABC]$/);
  });

  it("shows a check in progress as unsubmitted and explains an interruption", async () => {
    const teacher = await signIn("usr-teacher");
    const seen = await learner(teacher, "stu-devon");
    expect(seen.checks![0]).toMatchObject({ submittedAt: null, score: null, answered: 2, total: 5, outcome: null });
    expect(seen.flags.find((f) => f.type === "offline")!.reason).toContain("2 of 5 answers saved and not submitted");
  });

  it("answers a retried request once and refuses a stale tab without losing the saved answer", async () => {
    const devon = student(await signIn("stu-devon"));
    const session = await devon.session((await devon.today()).sessionId!);
    const item = session.items.find((i) => !(i.id in session.answers))!;
    const answer = getItem(item.id)!.answer;
    const id = requestId();
    const sent = await devon.respondRaw(session, item.id, answer, { requestId: id });
    // The reply was lost: the same request goes out again, even with the newer revision.
    const again = await devon.respondRaw(sent.data.session, item.id, answer, { requestId: id });
    expect(again.data.session.revision).toBe(sent.data.session.revision);
    expect((await devon.respondRaw(session, item.id, answer)).status).toBe(409);
    expect((await devon.session(session.id)).answers[item.id]).toBe(answer);
  });
});

describe("printable summary", () => {
  it("leaves out chat, flags and staff notes, and is audited as a report", async () => {
    const teacher = await signIn("usr-teacher");
    const summary = await learner(teacher, "stu-chloe", "?view=summary");
    contracts.learner.parse(summary);
    expect(summary).toMatchObject({ transcript: [], flags: [] });
    expect(summary.overrideReason).toBeUndefined();
    expect(summary.timeline.every((e) => !e.type.startsWith("flag_") && e.type !== "assigned")).toBe(true);
    const actions = (await tx((db) => db.audit.list({ targetUserId: "stu-chloe" }))).map((a) => a.action);
    expect(actions).toContain("report.learner_summary");
    expect(actions).not.toContain("transcript.viewed");
  });
});

describe("archived class", () => {
  it("disappears for the teacher and closes student work, without deleting it", async () => {
    const teacher = await signIn("usr-teacher");
    const cookie = await signIn("stu-ana");
    const ana = student(cookie);
    const session = await ana.session((await ana.today()).sessionId!);
    await tx(async (db) => db.classes.put({ ...(await db.classes.get(CLASS.id))!, archivedAt: new Date().toISOString() }));
    expect((await call<unknown[]>(classesRoute.GET, { cookie: teacher })).data).toEqual([]);
    for (const route of [classRoute.GET, csvRoute.GET, streamRoute.GET, assignRoute.GET]) {
      expect((await call(route, { cookie: teacher, params: CLASS })).status).toBe(404);
    }
    expect(await ana.today()).toMatchObject({ state: "no_assignment", sessionId: null, reason: expect.stringContaining("not in an active class") });
    expect((await ana.respondRaw(session, session.item!.id, "1")).status).toBe(403);
    expect((await call(progressRoute.GET, { cookie })).status).toBe(403);
    expect(await tx((db) => db.sessions.get(session.id))).toBeDefined();
  });
});

describe("live stream", () => {
  it("tells a reconnecting page to refetch, and only then", async () => {
    const cookie = await signIn("usr-teacher");
    const open = async (headers: Record<string, string>) => {
      const abort = new AbortController();
      const request = new Request("http://localhost/x", { headers: { cookie, ...headers }, signal: abort.signal });
      const response = await streamRoute.GET(request, { params: Promise.resolve(CLASS) });
      const reader = response.body!.getReader();
      let text = new TextDecoder().decode((await reader.read()).value);
      if (headers["last-event-id"]) text += new TextDecoder().decode((await reader.read()).value);
      abort.abort();
      return text;
    };
    const fresh = await open({});
    expect(fresh).toMatch(/id: \d+/);
    expect(fresh).not.toContain("class-changed");
    expect(await open({ "last-event-id": "1" })).toContain("class-changed");
  });
});

describe("round trips", () => {
  /** Counts waves of queries: everything asked for in parallel shares one wave. */
  function counting(db: Database) {
    let waves = 0;
    let waiting: (() => void)[] = [];
    const wait = () => new Promise<void>((resolve) => {
      if (!waiting.length) {
        setTimeout(() => {
          waves++;
          const go = waiting;
          waiting = [];
          go.forEach((f) => f());
        }, 0);
      }
      waiting.push(resolve);
    });
    const proxy = new Proxy(db, {
      get(target, name) {
        const table = Reflect.get(target, name) as unknown;
        if (typeof table !== "object" || table === null) return table;
        return new Proxy(table, {
          get: (t, op) => async (...args: unknown[]) => {
            await wait();
            return (Reflect.get(t, op) as (...a: unknown[]) => unknown)(...args);
          },
        });
      },
    });
    return { db: proxy, waves: () => waves };
  }

  it("loads a class of 30 in a handful of sequential round trips", async () => {
    await tx(async (db) => {
      const template = (await db.users.get("stu-ana"))!;
      const [open] = await db.sessions.list({ studentId: "stu-ana", closed: false });
      const assignment = (await db.assignments.get(open.assignmentId!))!;
      for (let i = 0; i < 20; i++) {
        const id = `stu-extra-${i}`;
        await db.users.put({ ...template, id, name: `Extra ${i}`, externalId: `X${i}` });
        await db.enrollments.put({ id: `enr-${id}`, classId: CLASS.id, studentId: id, startedAt: new Date().toISOString(), endedAt: null });
        const assignmentId = `asg-${id}`;
        await db.assignments.put({ ...assignment, id: assignmentId, studentId: id });
        await db.sessions.put({ ...open, id: `ses-${id}`, studentId: id, assignmentId });
      }
    });
    await tx(async (raw) => {
      const room = (await raw.classes.get(CLASS.id))!;
      const user = (await raw.users.get("usr-teacher"))!;
      const page = counting(raw);
      expect((await classDetail(page.db, room)).roster).toHaveLength(30);
      expect(page.waves()).toBeLessThanOrEqual(9);
      const list = counting(raw);
      await listClasses(list.db, user);
      expect(list.waves()).toBeLessThanOrEqual(8);
      const grouped = counting(raw);
      await groups(grouped.db, CLASS.id);
      expect(grouped.waves()).toBeLessThanOrEqual(5);
    });
  });
});

it("keeps every delayed sample separate from practice, check and placement families", () => {
  for (const skill of release.skills) {
    const used = new Set((["practice", "check", "placement"] as const).flatMap((pool) => skillItems(skill.id, pool).map((i) => i.family)));
    expect(skillItems(skill.id, "retention").some((i) => used.has(i.family)), skill.id).toBe(false);
  }
});
