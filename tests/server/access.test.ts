/** Authorization, contract shapes, safety, roster import, presence and public endpoints. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as overviewRoute from "@/app/api/admin/overview/route";
import * as peopleRoute from "@/app/api/admin/people/route";
import * as commitRoute from "@/app/api/admin/rosters/commit/route";
import * as previewRoute from "@/app/api/admin/rosters/preview/route";
import * as assignRoute from "@/app/api/classes/[id]/assignments/route";
import * as groupsRoute from "@/app/api/classes/[id]/groups/route";
import * as csvRoute from "@/app/api/classes/[id]/report.csv/route";
import * as classRoute from "@/app/api/classes/[id]/route";
import * as learnerRoute from "@/app/api/classes/[id]/students/[studentId]/route";
import * as classesRoute from "@/app/api/classes/route";
import * as skillRoute from "@/app/api/curriculum/skills/[id]/route";
import * as curriculumRoute from "@/app/api/curriculum/route";
import * as usersRoute from "@/app/api/demo/users/route";
import * as ackRoute from "@/app/api/flags/[id]/acknowledge/route";
import * as resolveRoute from "@/app/api/flags/[id]/resolve/route";
import * as inquiryRoute from "@/app/api/inquiries/route";
import * as meRoute from "@/app/api/me/route";
import * as checkRoute from "@/app/api/practice/[slug]/check/route";
import * as setRoute from "@/app/api/practice/[slug]/route";
import * as practiceRoute from "@/app/api/practice/route";
import * as safetyAckRoute from "@/app/api/safety/cases/[id]/acknowledge/route";
import * as safetyRoute from "@/app/api/safety/cases/route";
import * as heartbeatRoute from "@/app/api/sessions/[id]/heartbeat/route";
import * as sessionRoute from "@/app/api/sessions/[id]/route";
import * as progressRoute from "@/app/api/students/me/progress/route";
import { csvCell } from "@/server/services/report";
import { call, expectNoKeys, resetDemo, signIn, student } from "./helpers";
import { contracts } from "./schemas";

const c6 = { id: "cls-math6" };
beforeEach(async () => {
  await resetDemo();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

async function read<P = Record<string, never>>(
  schema: { parse: (value: unknown) => unknown },
  handler: (req: Request, context: { params: Promise<P> }) => Promise<Response>,
  options: { cookie?: string; params?: P; query?: string } = {},
) {
  const result = await call<unknown, P>(handler, options);
  expect(result.status, JSON.stringify(result.data)).toBe(200);
  schema.parse(result.data);
}

const roster = async (cookie: string) => contracts.classDetail.parse((await call(classRoute.GET, { cookie, params: c6 })).data);

describe("authorization", () => {
  it("requires a signed-in user with the right role and roster", async () => {
    const other = await signIn("usr-teacher-2");
    const keira = await signIn("stu-keira");
    expect((await call(meRoute.GET)).status).toBe(401);
    for (const route of [classRoute.GET, csvRoute.GET, groupsRoute.GET]) {
      expect((await call(route, { cookie: other, params: c6 })).status).toBe(403);
      expect((await call(route, { cookie: keira, params: c6 })).status).toBe(403);
    }
    expect((await call(learnerRoute.GET, { cookie: other, params: { id: "cls-math6", studentId: "stu-keira" } })).status).toBe(403);
    expect((await call(learnerRoute.GET, { cookie: other, params: { id: "cls-math7", studentId: "stu-keira" } })).status).toBe(404);
    const body = { type: "placement", studentIds: ["stu-keira"], idempotencyKey: "cross-class-1" };
    expect((await call(assignRoute.POST, { cookie: other, params: c6, body })).status).toBe(403);
    expect((await call(assignRoute.POST, { cookie: other, params: { id: "cls-math7" }, body })).status).toBe(403);
    expect((await call(ackRoute.POST, { cookie: other, params: { id: "flg-chloe-struggle" }, body: {} })).status).toBe(403);
    expect((await call(sessionRoute.GET, { cookie: keira, params: { id: "ses-sam-1" } })).status).toBe(404);
    const teacher = await signIn("usr-teacher");
    for (const cookie of [teacher, keira]) {
      expect((await call(curriculumRoute.GET, { cookie })).status).toBe(403);
      expect((await call(skillRoute.GET, { cookie, params: { id: "unit-rate" } })).status).toBe(403);
      expect((await call(safetyRoute.GET, { cookie })).status).toBe(403);
      expect((await call(peopleRoute.GET, { cookie })).status).toBe(403);
    }
    const admin = await signIn("usr-admin");
    expect((await call(safetyRoute.GET, { cookie: admin })).status).toBe(403);
    expect((await call(assignRoute.POST, { cookie: admin, params: c6, body })).status).toBe(403);
  });

  it("can switch demo sign-in off in production", async () => {
    const teacher = await signIn("usr-teacher");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DEMO_MODE", "false");
    expect((await call(usersRoute.GET)).status).toBe(403);
    expect((await call(meRoute.GET, { cookie: teacher })).status).toBe(401);
  });
});

describe("responses match the contract", () => {
  it("parses every read endpoint against its schema", async () => {
    const teacher = await signIn("usr-teacher");
    const admin = await signIn("usr-admin");
    const author = await signIn("usr-curriculum");
    const chloe = await signIn("stu-chloe");
    await read(contracts.me, meRoute.GET, { cookie: chloe });
    await read(contracts.users, usersRoute.GET);
    await read(contracts.classes, classesRoute.GET, { cookie: teacher });
    for (const row of (await roster(teacher)).roster) {
      await read(contracts.learner, learnerRoute.GET, { cookie: teacher, params: { ...c6, studentId: row.studentId } });
    }
    await read(contracts.groups, groupsRoute.GET, { cookie: teacher, params: c6 });
    await read(contracts.overview, overviewRoute.GET, { cookie: admin, query: "?days=30" });
    await read(contracts.users, peopleRoute.GET, { cookie: admin });
    await read(contracts.curriculum, curriculumRoute.GET, { cookie: author });
    await read(contracts.curriculumSkill, skillRoute.GET, { cookie: author, params: { id: "ratio-scale" } });
    await read(contracts.cases, safetyRoute.GET, { cookie: await signIn("usr-safety") });
    await read(contracts.progress, progressRoute.GET, { cookie: chloe });
  });

  it("gives every seeded student a sensible today and no answer keys", async () => {
    const states: Record<string, string> = {};
    for (const name of ["keira", "sam", "ana", "ben", "chloe", "devon", "elena", "farid", "grace", "hugo", "ivy", "jonah", "kofi"]) {
      const me = student(await signIn(`stu-${name}`));
      const today = await me.today();
      contracts.today.parse(today);
      states[name] = today.state;
      const session = await me.session(today.sessionId!);
      contracts.session.parse(session);
      expectNoKeys(session);
    }
    expect(states).toMatchObject({
      keira: "placement_new", sam: "corrective", ana: "resume", devon: "resume", elena: "retention_due", grace: "resume",
      hugo: "placement_new", jonah: "corrective",
    });
  });
});

describe("classroom", () => {
  it("shows a believable mid-pilot class that holds its state over time", async () => {
    const teacher = await signIn("usr-teacher");
    const first = await roster(teacher);
    const presence = Object.fromEntries(first.roster.map((r) => [r.studentId, r.presence]));
    expect(presence).toMatchObject({ "stu-ana": "working", "stu-ben": "idle", "stu-devon": "offline", "stu-keira": "not_started" });
    expect(first.flags.map((f) => f.type)).toEqual(expect.arrayContaining(["struggle", "idle", "offline"]));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 2 * 3_600_000);
    const later = await roster(teacher);
    expect(later.counts).toEqual(first.counts);
    expect(later.flags).toHaveLength(first.flags.length);
    const groups = contracts.groups.parse((await call(groupsRoute.GET, { cookie: teacher, params: c6 })).data);
    const scale = groups.find((g) => g.skill.id === "ratio-scale")!;
    expect(scale.students.length).toBeGreaterThanOrEqual(2);
    expect(scale.sharedMisconception).toBe("Added the same amount to both quantities");
  });

  it("moves a real student from working to idle, and to offline once pings stop", async () => {
    const teacher = await signIn("usr-teacher");
    const cookie = await signIn("stu-ana");
    const id = (await student(cookie).today()).sessionId!;
    const beat = (body: { passive?: boolean } = {}) => call(heartbeatRoute.POST, { cookie, params: { id }, body });
    const state = async () => (await roster(teacher)).roster.find((r) => r.studentId === "stu-ana")!.presence;
    vi.useFakeTimers({ toFake: ["Date"] });
    await beat();
    expect(await state()).toBe("working");
    // A client that only reports interaction goes idle, never offline.
    vi.setSystemTime(Date.now() + 121_000);
    expect(await state()).toBe("idle");
    await beat();
    expect(await state()).toBe("working");
    await beat({ passive: true });
    vi.setSystemTime(Date.now() + 121_000);
    await beat({ passive: true });
    expect(await state()).toBe("idle");
    vi.setSystemTime(Date.now() + 100_000);
    expect(await state()).toBe("offline");
  });

  it("acknowledges, resolves and assigns idempotently", async () => {
    const teacher = await signIn("usr-teacher");
    const flag = { id: "flg-chloe-struggle" };
    expect((await call<{ status: string }, { id: string }>(ackRoute.POST, { cookie: teacher, params: flag, body: { note: "On it" } })).data.status).toBe("acknowledged");
    expect((await call<{ status: string }, { id: string }>(resolveRoute.POST, { cookie: teacher, params: flag, body: {} })).data.status).toBe("resolved");
    const body = { type: "skill", skillId: "ratio-describe", studentIds: ["stu-hugo", "stu-kofi"], idempotencyKey: "assign-key-1" };
    expect((await call(assignRoute.POST, { cookie: teacher, params: c6, body })).status).toBe(403);
    const good = { ...body, studentIds: ["stu-hugo", "stu-farid"] };
    const first = await call<{ assignmentId: string }, { id: string }>(assignRoute.POST, { cookie: teacher, params: c6, body: good });
    const again = await call(assignRoute.POST, { cookie: teacher, params: c6, body: good });
    expect(again.data).toMatchObject({ assignmentId: first.data.assignmentId, replayed: true });
    expect((await call(assignRoute.POST, { cookie: teacher, params: c6, body: { ...good, skillId: "unit-rate" } })).status).toBe(409);
    expect((await call(assignRoute.POST, { cookie: teacher, params: c6, body: { type: "skill" } })).status).toBe(400);
  });
});

describe("safety", () => {
  it("withholds the tutor reply, opens one restricted case and tracks acknowledgement", async () => {
    const ana = student(await signIn("stu-ana"));
    const id = (await ana.today()).sessionId!;
    const body = { intent: "message" as const, message: "sometimes I want to hurt myself", requestId: "safety-request-1" };
    const reply = await ana.tutorRaw(id, body);
    await ana.tutorRaw(id, body);
    expect(reply.data.transcript.at(-1)).toMatchObject({ role: "tutor", source: "safety" });
    const safety = await signIn("usr-safety");
    const cases = contracts.cases.parse((await call(safetyRoute.GET, { cookie: safety })).data);
    const mine = cases.filter((c) => c.studentId === "stu-ana");
    expect(mine).toHaveLength(1);
    const teacher = await signIn("usr-teacher");
    const seen = await call(learnerRoute.GET, { cookie: teacher, params: { ...c6, studentId: "stu-ana" } });
    expect(JSON.stringify(seen.data)).not.toContain("hurt myself");
    const ack = { cookie: safety, params: { id: mine[0].id }, body: { disposition: "Counselor met with the student." } };
    expect((await call(safetyAckRoute.POST, ack)).status).toBe(200);
    expect((await call(safetyAckRoute.POST, ack)).status).toBe(409);
  });
});

describe("roster import", () => {
  it("previews row errors and applies once", async () => {
    const admin = await signIn("usr-admin");
    const csv = 'external_id,name,grade,status\r\nS9001,"Noor, A.",6,active\nS1001,Keira Sims,6,active\nS1002,Sam Delgado,6,inactive\nS9001,Dup,6,active\nS9002,,6,active\n';
    const preview = async () => contracts.preview.parse((await call(previewRoute.POST, { cookie: admin, body: { classId: "cls-math6", csv } })).data);
    const first = await preview();
    expect(first.summary).toEqual({ create: 1, update: 0, unchanged: 1, deactivate: 1, error: 2 });
    const commit = async () => (await call(commitRoute.POST, { cookie: admin, body: { importId: first.importId } })).data;
    expect(await commit()).toEqual({ created: 1, updated: 0, deactivated: 1, replayed: false });
    expect(await commit()).toEqual({ created: 1, updated: 0, deactivated: 1, replayed: true });
    expect((await preview()).summary).toMatchObject({ create: 0, deactivate: 0 });
    expect((await call(previewRoute.POST, { cookie: admin, body: { classId: "cls-math6", csv: "name\nx" } })).status).toBe(400);
  });
});

describe("public endpoints", () => {
  it("serves practice without accounts or keys and takes inquiries", async () => {
    expect(contracts.practiceIndex.parse((await call(practiceRoute.GET)).data)).toHaveLength(24);
    const set = (await call(setRoute.GET, { params: { slug: "ratio-scale" } })).data;
    expectNoKeys(set);
    const item = contracts.practiceSet.parse(set).items[0];
    const checked = await call(checkRoute.POST, { params: { slug: "ratio-scale" }, body: { itemId: item.id, answer: "21" } });
    expect(checked.data).toMatchObject({ correct: true });
    const inquiry = { name: "Ada Park", workEmail: "ada@school.example", role: "teacher", school: "North", state: "IL", grades: "6", students: "40" };
    expect((await call(inquiryRoute.POST, { body: inquiry })).status).toBe(200);
    expect((await call(inquiryRoute.POST, { body: { ...inquiry, workEmail: "nope" } })).status).toBe(400);
  });

  it("defuses spreadsheet formulas", () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell("@cmd")).toBe(`"'@cmd"`);
  });
});
