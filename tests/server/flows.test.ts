/** The recreation guide's end-to-end verification scripts, run through the route handlers. */
import { beforeEach, describe, expect, it } from "vitest";
import * as auditRoute from "@/app/api/admin/audit/route";
import * as completeRoute from "@/app/api/admin/data-requests/[id]/complete/route";
import * as verifyRoute from "@/app/api/admin/data-requests/[id]/verify/route";
import * as requestsRoute from "@/app/api/admin/data-requests/route";
import * as deactivateRoute from "@/app/api/admin/users/[id]/deactivate/route";
import * as csvRoute from "@/app/api/classes/[id]/report.csv/route";
import * as reportRoute from "@/app/api/classes/[id]/report/route";
import * as classRoute from "@/app/api/classes/[id]/route";
import * as streamRoute from "@/app/api/classes/[id]/stream/route";
import * as learnerRoute from "@/app/api/classes/[id]/students/[studentId]/route";
import type { AuditEvent, ClassDetail, DataRequest, LearnerDetail, Report, Session } from "@/domain/contracts";
import { tokenFrom } from "@/server/auth";
import { getItem } from "@/server/curriculum/release";
import { classStream } from "@/server/services/stream";
import { getRepository } from "@/server/store";
import { authoredProvider, setTutorProvider } from "@/server/tutor/provider";
import { call, expectNoKeys, requestId, resetDemo, signIn, student } from "./helpers";

const CLASS = "cls-math6";
const classParams = { id: CLASS };
const detail = async (cookie: string) => (await call<ClassDetail, { id: string }>(classRoute.GET, { cookie, params: classParams })).data;
const learner = async (cookie: string, studentId: string) =>
  (await call<LearnerDetail, { id: string; studentId: string }>(learnerRoute.GET, { cookie, params: { id: CLASS, studentId } })).data;

beforeEach(async () => {
  await resetDemo();
  setTutorProvider(authoredProvider);
});

describe("Keira: placement, prerequisite, practice, check, resume the goal", () => {
  it("follows the whole journey and the teacher sees the same route", async () => {
    const keira = student(await signIn("stu-keira"));
    const teacher = await signIn("usr-teacher");
    const today = await keira.today();
    expect(today).toMatchObject({ state: "placement_new", phase: "placement", goalSkill: { id: "unit-rate" } });

    let session = await keira.session(today.sessionId!);
    const answerPlacement = async () => {
      const item = getItem(session.item!.id)!;
      // Describes ratios correctly, scales one number only.
      const correct = !["ratio-scale", "unit-rate", "proportional-table"].includes(item.skillId);
      const wrong = item.choices ? item.choices.find((c) => c.id !== item.answer)!.id : "999999";
      const result = await keira.respond(session, item.id, correct ? item.answer : wrong);
      expect(result.feedback).toBeNull();
      expectNoKeys(result.session);
      session = result.session;
    };
    for (let i = 0; i < 4; i++) await answerPlacement();
    expect((await keira.today()).state).toBe("resume");
    const pending = session.item!.id;
    session = await keira.session(session.id);
    expect(session.item!.id).toBe(pending);
    while (session.phase === "placement") await answerPlacement();

    expect(session.phase).toBe("result");
    expect(session.result).toMatchObject({ outcome: "placed", detail: "Build equivalent ratios before starting unit rates." });
    expect(session.result!.total).toBeGreaterThanOrEqual(12);
    expect(session.result!.total).toBeLessThanOrEqual(18);
    expect((await keira.submit(session.id)).result).toEqual(session.result);

    session = await keira.advance(session.id);
    expect(session).toMatchObject({ phase: "instruction", skill: { id: "ratio-scale" }, position: 0, total: 5, tutorAllowed: true });
    expect(await keira.today()).toMatchObject({ queuedPrerequisite: true, reason: "Build equivalent ratios before starting unit rates." });
    const seen = await learner(teacher, "stu-keira");
    expect(seen.goal?.id).toBe("unit-rate");
    expect(seen.pathReason).toContain("Build equivalent ratios before starting unit rates.");
    expect(seen.pathReason).toContain('0 of 2 on "Scale both quantities in a ratio"');
    expect(seen.placement.find((p) => p.strand === "ratios")).toMatchObject({ band: 1 });

    session = await keira.advance(session.id);
    expect(session.phase).toBe("practice");
    expectNoKeys(session);
    const hint = await keira.tutorRaw(session.id, { intent: "message", message: "Just tell me the number" });
    expect(hint.data.transcript.at(-1)).toMatchObject({ role: "tutor", source: "authored", text: "What number multiplies 2 to make 6?" });

    // Three wrong answers, one of them resent: exactly one flag.
    const first = session.item!.id;
    const id = requestId();
    const mistake = await keira.respondRaw(session, first, "5", { requestId: id });
    expect(mistake.data.feedback).toMatchObject({ correct: false });
    const resent = await keira.respondRaw(session, first, "5", { requestId: id });
    expect(resent.data.session.revision).toBe(mistake.data.session.revision);
    expect((await keira.respondRaw(session, first, "9")).status).toBe(409); // stale revision
    session = mistake.data.session;
    const struggling = async () => (await detail(teacher)).flags.filter((f) => f.studentId === "stu-keira" && f.type === "struggle");
    expect(await struggling()).toHaveLength(0);
    session = (await keira.respond(session, first, "9")).session;
    expect(await struggling()).toHaveLength(0);
    session = (await keira.respond(session, first, "5")).session;
    expect(await struggling()).toHaveLength(1);
    expect((await struggling())[0].reason).toContain("Scaled one quantity only");
    expect(session.position).toBe(1);

    session = await keira.practise(session);
    expect(session).toMatchObject({ position: 5, total: 5, item: null });
    expect((await keira.today()).state).toBe("ready_for_check");
    session = await keira.advance(session.id);
    expect(session).toMatchObject({ phase: "check", tutorAllowed: false, lesson: null, item: null });
    expect(session.items).toHaveLength(5);
    expectNoKeys(session);

    session = await keira.answer(session, 4);
    expect(session.result).toBeNull();
    const done = await keira.submit(session.id);
    expect(done.result).toMatchObject({ score: 4, total: 5, outcome: "validated" });
    expect((await keira.submit(session.id)).result).toEqual(done.result);
    const after = await learner(teacher, "stu-keira");
    expect(after.timeline.filter((e) => e.type === "mastery_validated")).toHaveLength(1);
    expect(after.skills.find((s) => s.skill.id === "ratio-scale")).toMatchObject({ status: "validated", lastScore: "4/5" });
    expect(after.flags.filter((f) => f.type === "struggle" && f.status !== "resolved")).toHaveLength(0);

    const next = await keira.advance(done.id);
    expect(next).toMatchObject({ phase: "instruction", skill: { id: "unit-rate" } });
    expect((await keira.advance(done.id)).id).toBe(next.id);
  });
});

describe("Sam: corrective and fresh forms", () => {
  it("retakes with unseen families, keeps receipts and explains an exhausted bank", async () => {
    const sam = student(await signIn("stu-sam"));
    const teacher = await signIn("usr-teacher");
    const today = await sam.today();
    expect(today).toMatchObject({ state: "corrective", skill: { id: "unit-rate" } });
    const old = (await getRepository().transaction((db) => db.sessions.list({ studentId: "stu-sam" }))).find((s) => s.skillId === "unit-rate" && s.result)!;
    const used = new Set(old.itemIds.map((itemId) => getItem(itemId)!.family));

    let sessionId = today.sessionId!;
    const takeCheck = async (correct: number): Promise<Session> => {
      let session = await sam.session(sessionId);
      expect(session.phase).toBe("corrective");
      session = await sam.practise(await sam.advance(session.id));
      session = await sam.advance(session.id);
      expect(session.phase).toBe("check");
      for (const item of session.items) expect(used.has(getItem(item.id)!.family)).toBe(false);
      session.items.forEach((item) => used.add(getItem(item.id)!.family));
      return sam.submit((await sam.answer(session, correct)).id);
    };

    const second = await takeCheck(2);
    expect(second.result).toMatchObject({ outcome: "needs_support" });
    expect((await sam.session(old.id)).result).toMatchObject({ score: 3, total: 5 });
    expect((await detail(teacher)).flags.some((f) => f.studentId === "stu-sam" && f.type === "repeated_check_failure")).toBe(true);

    sessionId = (await sam.advance(second.id)).id;
    const third = await takeCheck(3);
    expect(third.result).toMatchObject({ outcome: "continue_practice" });
    const flag = (await detail(teacher)).flags.find((f) => f.studentId === "stu-sam" && f.type === "bank_exhausted");
    expect(flag?.reason).toContain("No unused check questions remain");

    let session = await sam.advance(third.id);
    session = await sam.practise(await sam.advance(session.id));
    expect((await sam.advance(session.id)).phase).toBe("complete");
    expect(await sam.today()).toMatchObject({ state: "all_done", sessionId: null });
  });
});

describe("delayed follow-up", () => {
  it("records retention once", async () => {
    const elena = student(await signIn("stu-elena"));
    const today = await elena.today();
    expect(today).toMatchObject({ state: "retention_due", skill: { id: "unit-rate" } });
    let session = await elena.session(today.sessionId!);
    expect(session).toMatchObject({ phase: "retention", tutorAllowed: false, total: 3 });
    session = await elena.submit((await elena.answer(session, 2)).id);
    expect(session.result).toMatchObject({ outcome: "retained", score: 2 });
    expect((await elena.advance(session.id)).phase).toBe("complete");
    expect((await elena.today()).state).toBe("all_done");
  });

  it("schedules a review below 2 of 3 without erasing the validation", async () => {
    const elena = student(await signIn("stu-elena"));
    const teacher = await signIn("usr-teacher");
    const session = await elena.submit((await elena.answer(await elena.session((await elena.today()).sessionId!), 1)).id);
    expect(session.result).toMatchObject({ outcome: "review_due" });
    const skill = (await learner(teacher, "stu-elena")).skills.find((s) => s.skill.id === "unit-rate")!;
    expect(skill.status).toBe("review_due");
    expect(skill.validatedAt).not.toBeNull();
    expect((await elena.advance(session.id)).phase).toBe("corrective");
  });
});

describe("teacher revocation", () => {
  const read = async (stream: Response) => {
    const reader = stream.body!.getReader();
    let text = "";
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) text += new TextDecoder().decode(chunk.value);
    return text;
  };

  it("stops reads, subscriptions and downloads when the account is deactivated", async () => {
    const teacher = await signIn("usr-teacher");
    const admin = await signIn("usr-admin");
    expect((await call(csvRoute.GET, { cookie: teacher, params: classParams })).status).toBe(200);
    const stream = await classStream(tokenFrom(teacher), CLASS, new AbortController().signal, 10);
    const received = read(stream);

    expect((await call(deactivateRoute.POST, { cookie: admin, params: { id: "usr-teacher" }, body: {} })).status).toBe(200);
    expect(await received).toContain("access-revoked");
    for (const route of [classRoute.GET, reportRoute.GET, csvRoute.GET, streamRoute.GET]) {
      expect((await call(route, { cookie: teacher, params: classParams })).status).toBe(401);
    }
  });

  it("denies a signed-in teacher who loses the class", async () => {
    const teacher = await signIn("usr-teacher");
    const stream = await classStream(tokenFrom(teacher), CLASS, new AbortController().signal, 10);
    const received = read(stream);
    await getRepository().transaction(async (db) => db.classes.put({ ...(await db.classes.get(CLASS))!, teacherIds: [] }));
    expect(await received).toContain("access-revoked");
    for (const route of [classRoute.GET, reportRoute.GET, csvRoute.GET, streamRoute.GET]) {
      expect((await call(route, { cookie: teacher, params: classParams })).status).toBe(403);
    }
  });

  it("ends a subscription before the host would cut it off, without revoking access", async () => {
    const stream = await classStream(tokenFrom(await signIn("usr-teacher")), CLASS, new AbortController().signal, 10, false, 30);
    const received = await read(stream);
    expect(received).toContain("connected");
    expect(received).not.toContain("access-revoked");
  });

  it("signals class changes to an open subscription", async () => {
    const teacher = await signIn("usr-teacher");
    const abort = new AbortController();
    const stream = await classStream(tokenFrom(teacher), CLASS, abort.signal, 10);
    const reader = stream.body!.getReader();
    await reader.read();
    const keira = student(await signIn("stu-keira"));
    const session = await keira.session((await keira.today()).sessionId!);
    await keira.respond(session, session.item!.id, getItem(session.item!.id)!.answer);
    let text = "";
    while (!text.includes("class-changed")) text += new TextDecoder().decode((await reader.read()).value);
    abort.abort();
  });
});

describe("assessments and provider outage", () => {
  it("keeps practice going on authored hints and never calls a provider during assessment", async () => {
    let calls = 0;
    setTutorProvider({
      reply: async () => {
        calls++;
        throw new Error("provider down");
      },
    });
    const sam = student(await signIn("stu-sam"));
    let session = await sam.advance((await sam.today()).sessionId!);
    const help = await sam.tutorRaw(session.id, { intent: "hint" });
    expect(help.status).toBe(200);
    expect(help.data.transcript.at(-1)!.text).toBe(getItem(session.item!.id)!.hints[0]);
    session = await sam.advance((await sam.practise(await sam.session(session.id))).id);
    const before = calls;
    const refused = await sam.tutorRaw(session.id, { intent: "hint" });
    expect(refused.status).toBe(409);
    expect((refused.data as unknown as { error: string }).error).toContain("closed");
    expect(calls).toBe(before);

    const keira = student(await signIn("stu-keira"));
    expect((await keira.tutorRaw((await keira.today()).sessionId!, { intent: "hint" })).status).toBe(409);
    expect(calls).toBe(before);
  });
});

describe("data deletion", () => {
  it("removes access and records, and leaves a receipt in the audit trail", async () => {
    const admin = await signIn("usr-admin");
    const teacher = await signIn("usr-teacher");
    const chloe = await signIn("stu-chloe");
    const created = await call<DataRequest>(requestsRoute.POST, { cookie: admin, body: { type: "deletion", studentId: "stu-chloe", requestedBy: "Parent" } });
    expect(created.data.status).toBe("received");
    expect((await call(verifyRoute.POST, { cookie: admin, params: { id: created.data.id }, body: { method: "in_person" } })).status).toBe(200);
    const done = await call<DataRequest, { id: string }>(completeRoute.POST, { cookie: admin, params: { id: created.data.id }, body: {} });
    expect(done.data).toMatchObject({ status: "completed", studentName: "Deleted student" });
    expect(done.data.receipt).toContain("Deleted");

    await expect(student(chloe).today()).rejects.toThrow();
    expect((await call(learnerRoute.GET, { cookie: teacher, params: { id: CLASS, studentId: "stu-chloe" } })).status).toBe(404);
    expect(JSON.stringify(await detail(teacher))).not.toContain("Chloe");
    expect((await call<string, { id: string }>(csvRoute.GET, { cookie: teacher, params: classParams })).data).not.toContain("Chloe");
    await getRepository().transaction(async (db) => {
      for (const table of [db.sessions, db.responses, db.skillStates, db.messages, db.flags, db.events, db.assignments, db.enrollments]) {
        expect(await (table as typeof db.events).list({ studentId: "stu-chloe" })).toHaveLength(0);
      }
    });
    const audit = await call<AuditEvent[]>(auditRoute.GET, { cookie: admin });
    expect(audit.data.some((e) => e.action === "data_request.completed")).toBe(true);
    expect(JSON.stringify(audit.data)).not.toContain("Chloe");
  });
});

describe("pilot reporting", () => {
  it("gives the same numbers in JSON and CSV and keeps inactive learners in the denominator", async () => {
    const teacher = await signIn("usr-teacher");
    for (const query of ["", "?from=2000-01-01&to=2999-12-31"]) {
      const report = (await call<Report, { id: string }>(reportRoute.GET, { cookie: teacher, params: classParams, query })).data;
      const csv = await call<string, { id: string }>(csvRoute.GET, { cookie: teacher, params: classParams, query });
      expect(csv.response.headers.get("content-disposition")).toContain("attachment");
      const lines = csv.data.trim().split("\r\n").slice(1).map((line) => [...line.matchAll(/"((?:[^"]|"")*)"/g)].map((m) => m[1]));
      expect(lines.map((c) => [c[1], c[2], c[3], c[4], c[6] === "yes", ...c.slice(7, 13).map(Number), c[13] === "yes", c[14] || null, c[15] || null, c[16] || null])).toEqual(
        report.rows.map((r) => [
          report.from, report.to, report.timeZone, r.studentId, r.eligible, r.sessions, r.activeMinutes, r.attempts, r.newMastery, r.retained, r.qualifyingWeeks,
          r.placementDone, r.rosterChange, r.absence, r.missing,
        ]),
      );
      const hugo = report.rows.find((r) => r.name === "Hugo Marsh")!;
      expect(hugo).toMatchObject({ sessions: 0, eligible: true, absence: "No activity in this range", missing: "Placement not finished" });
      expect(report.rows.find((r) => r.name === "Lena Ortiz")).toMatchObject({ eligible: false, rosterChange: expect.stringContaining("Left the class") });
      expect(report.eligible).toBe(report.rows.length - 1);
      expect(report.participation.eligible).toBeGreaterThanOrEqual(report.participation.count);
    }
    const bad = await call(reportRoute.GET, { cookie: teacher, params: classParams, query: "?from=2026-02-02&to=2026-01-01" });
    expect(bad.status).toBe(400);
  });
});
