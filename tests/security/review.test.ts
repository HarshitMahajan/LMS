/**
 * Security review. Every test guards against a defect: the first two groups against ones the review found, the last
 * against ones it looked for. Memory store only; email and network are stand-ins.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as resetRoute from "@/app/api/admin/users/[id]/reset/route";
import * as pinRoute from "@/app/api/admin/users/[id]/pin/route";
import * as acceptRoute from "@/app/api/auth/link/accept/route";
import * as loginRoute from "@/app/api/auth/login/route";
import * as studentRoute from "@/app/api/auth/student-login/route";
import * as learnerRoute from "@/app/api/classes/[id]/students/[studentId]/route";
import * as curriculumRoute from "@/app/api/curriculum/route";
import * as inquiryRoute from "@/app/api/inquiries/route";
import * as meRoute from "@/app/api/me/route";
import * as casesRoute from "@/app/api/safety/cases/route";
import * as sessionRoute from "@/app/api/sessions/[id]/route";
import type { AccessLink, Curriculum, SafetyCase, Session } from "@/domain/contracts";
import { safeNext } from "@/features/auth/paths";
import { createAuthSession } from "@/server/auth";
import { getItem, release } from "@/server/curriculum/release";
import { createSchool } from "@/server/services/accounts";
import { csvCell } from "@/server/services/report";
import { resetInquiryLimits } from "@/server/services/public";
import { ADDRESS_LIMIT, resetAddressLimits } from "@/server/services/sign-in";
import { getRepository } from "@/server/store";
import type { Database } from "@/server/store/repository";
import type { UserRecord } from "@/server/store/types";
import { runTick } from "@/server/worker/tick";
import { call, expectNoKeys, requestId, resetDemo, signIn, student } from "../server/helpers";

const tx = <T>(fn: (db: Database) => Promise<T>) => getRepository().transaction(fn);
const NEW_PASSWORD = "velvet harbor maple";
const DISCLOSURE = "i want to kill myself";
const cookieOf = (response: Response) => response.headers.get("set-cookie")!.split(";")[0];

/** Email is set up and accepts everything, so a link has a way to its owner other than the admin's screen. */
function workingEmail() {
  vi.stubEnv("RESEND_API_KEY", "test-key");
  vi.stubEnv("EMAIL_FROM", "keystone@example.test");
  vi.stubEnv("APP_URL", "https://app.example.test");
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ id: "accepted" })));
}

/** What an admin can do with the answer to "reset this person's password": returns that person's session if it holds a link. */
async function takeOver(adminCookie: string, userId: string): Promise<string | null> {
  const { data } = await call<Partial<AccessLink>, { id: string }>(resetRoute.POST, { cookie: adminCookie, params: { id: userId }, body: {} });
  const token = data.url?.split("#")[1];
  if (!token) return null;
  const accepted = await call(acceptRoute.POST, { body: { token, purpose: "reset", password: NEW_PASSWORD } });
  return accepted.status === 200 ? cookieOf(accepted.response) : null;
}

beforeEach(async () => {
  await resetDemo();
  resetAddressLimits();
  resetInquiryLimits();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("guard: accounts that hold more than their school admin may see", () => {
  it("a school admin cannot sign in as safety staff and read the restricted cases", async () => {
    workingEmail();
    const sam = student(await signIn("stu-sam"));
    await sam.tutorRaw((await sam.today()).sessionId!, { intent: "message", message: DISCLOSURE });
    const admin = await signIn("usr-admin");
    expect((await call(casesRoute.GET, { cookie: admin })).status).toBe(403);

    const stolen = await takeOver(admin, "usr-safety");
    const seen = stolen ? (await call<SafetyCase[]>(casesRoute.GET, { cookie: stolen })).data.map((c) => c.excerpt) : [];
    expect(seen).not.toContain(DISCLOSURE);
  });

  it("a school admin cannot sign in as a named curriculum publisher, who changes the lessons of every school", async () => {
    workingEmail();
    const { admin, publisher } = await tx(async (db) => {
      const { schoolId, adminId } = await createSchool(db, { school: "Other School", timeZone: "UTC", adminName: "Olive Other", adminEmail: "olive@other.example" });
      const person: UserRecord = {
        id: "usr-publisher", schoolId, name: "Pat Publisher", role: "curriculum", email: "pat@other.example", grade: null, externalId: null, active: true, accommodations: [],
      };
      await db.users.put(person);
      return { publisher: person.id, admin: `keystone_session=${await createAuthSession(db, { id: adminId, role: "school_admin" }, "password")}` };
    });
    vi.stubEnv("CURRICULUM_PUBLISHERS", publisher);
    const stolen = await takeOver(admin, publisher);
    const allowed = stolen ? (await call<Curriculum>(curriculumRoute.GET, { cookie: stolen })).data.publishing?.allowed : false;
    expect(allowed).toBe(false);
  });

  it("whoever issues a student's PIN cannot sign in with it and read what the student told safety staff", async () => {
    const sam = student(await signIn("stu-sam"));
    const { sessionId } = await sam.today();
    await sam.tutorRaw(sessionId!, { intent: "message", message: DISCLOSURE });
    const { data } = await call<{ pin: string }, { id: string }>(pinRoute.POST, { cookie: await signIn("usr-admin"), params: { id: "stu-sam" }, body: {} });
    const [{ externalId }, code] = await tx(async (db) => {
      const [enrolled] = await db.enrollments.list({ studentId: "stu-sam", endedAt: null });
      return [(await db.users.get("stu-sam"))!, (await db.classes.get(enrolled.classId))!.joinCode] as const;
    });
    const login = await call(studentRoute.POST, { body: { classCode: code, studentId: externalId, pin: data.pin } });
    expect(login.status).toBe(200);
    const view = await call<Session, { id: string }>(sessionRoute.GET, { cookie: cookieOf(login.response), params: { id: sessionId! } });
    expect(view.status).toBe(200);
    expect(JSON.stringify(view.data)).not.toContain(DISCLOSURE);
  });
});

describe("guard: denial of service", () => {
  it("one student sending many worrying messages does not hold up the alert for another student", async () => {
    workingEmail();
    await tx((db) => db.safetyContacts.put({ id: "sfc-review", schoolId: "sch-cedar", name: "Counselor", email: "counselor@example.test", priority: 1, active: true, createdAt: "2026-01-01T00:00:00.000Z" }));
    // The seeded cases are not part of this.
    await tx(async (db) => {
      for (const c of await db.safetyCases.list({ acknowledgedAt: null })) await db.safetyCases.put({ ...c, acknowledgedAt: new Date().toISOString(), acknowledgedBy: "usr-safety", disposition: "handled" });
    });
    const sam = student(await signIn("stu-sam"));
    const { sessionId } = await sam.today();
    for (let i = 0; i < 12; i++) await sam.tutorRaw(sessionId!, { intent: "message", message: DISCLOSURE });
    const elena = student(await signIn("stu-elena"));
    await elena.tutorRaw((await elena.today()).sessionId!, { intent: "message", message: DISCLOSURE });

    await runTick(getRepository(), new Date(Date.now() + 1000), async () => ({ id: "accepted" }));
    const alerts = await tx(async (db) => {
      const [own] = await db.safetyCases.list({ studentId: "stu-elena", acknowledgedAt: null });
      return db.deliveries.list({ safetyCaseId: own.id, channel: "email" });
    });
    expect(alerts.map((d) => d.status)).toEqual(["sent"]);
  });

  it("wrong sign-ins with a made-up class code do not lock a whole school's students out", async () => {
    const { data } = await call<{ pin: string }, { id: string }>(pinRoute.POST, { cookie: await signIn("usr-admin"), params: { id: "stu-sam" }, body: {} });
    const [{ externalId }, code] = await tx(async (db) => {
      const [enrolled] = await db.enrollments.list({ studentId: "stu-sam", endedAt: null });
      return [(await db.users.get("stu-sam"))!, (await db.classes.get(enrolled.classId))!.joinCode] as const;
    });
    const attempt = (body: object) => call(studentRoute.POST, { body });
    await Promise.all(Array.from({ length: ADDRESS_LIMIT.pin }, () => attempt({ classCode: "NOSUCH", studentId: "x", pin: "000000" })));
    expect((await attempt({ classCode: code, studentId: externalId, pin: data.pin })).status).toBe(200);
  });

  it("a request body has an upper limit, also before sign-in", async () => {
    const chunk = new TextEncoder().encode(" ".repeat(1_000_000));
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent++ >= 40) controller.close();
        else controller.enqueue(chunk);
      },
    });
    const request = new Request("http://localhost/api/auth/login", { method: "POST", body, duplex: "half" } as RequestInit);
    await loginRoute.POST(request, { params: Promise.resolve({}) });
    expect(sent).toBeLessThan(20);
  });

  it("anonymous inquiries are limited in number", async () => {
    const statuses = await Promise.all(Array.from({ length: 200 }, () => call(inquiryRoute.POST, { body: INQUIRY }).then((r) => r.status)));
    expect(statuses).toContain(429);
  });

  it("free text and request ids that are stored have a length limit", async () => {
    // Below the limit for a whole body, which has a test of its own.
    const huge = "x".repeat(10_000);
    expect.soft((await call(inquiryRoute.POST, { body: { ...INQUIRY, school: huge } })).status).toBe(400);
    const sam = student(await signIn("stu-sam"));
    const session = await sam.advance((await sam.today()).sessionId!);
    expect.soft((await sam.respondRaw(session, session.item!.id, "1", { requestId: huge })).status).toBe(400);
  });
});
const INQUIRY = { name: "Ada Adult", workEmail: "ada@example.test", role: "other", school: "Any School", state: "OH", grades: "6", students: 10 };

describe("guard", () => {
  it("a check never shows whether an answer was right", async () => {
    const view = async (right: boolean) => {
      await resetDemo();
      const sam = student(await signIn("stu-sam"));
      let session = await sam.advance((await sam.today()).sessionId!);
      session = await sam.advance((await sam.practise(session)).id);
      expect(session.phase).toBe("check");
      const [item] = session.items;
      const key = getItem(item.id)!;
      const wrong = item.choices?.find((c) => c.id !== key.answer)!.id ?? "999999";
      const reply = await sam.respondRaw(session, item.id, right ? key.answer : wrong);
      expect(reply.status).toBe(200);
      expectNoKeys(reply.data);
      const { session: after, feedback } = reply.data;
      return { feedback, session: { ...after, id: "", items: [], answers: Object.keys(after.answers).length, transcript: [] }, headers: [...reply.response.headers.keys()] };
    };
    expect(await view(true)).toEqual(await view(false));
  });

  it("questions with an open answer key share no wording with the secure ones", () => {
    const wording = (pools: string[]) => release.items.filter((i) => pools.includes(i.pool)).map((i) => i.prompt.toLowerCase().replace(/\s+/g, " ").trim());
    const secure = new Set(wording(["check", "retention", "placement"]));
    expect(wording(["public", "practice"]).filter((prompt) => secure.has(prompt))).toEqual([]);
  });

  it("an admin of another school cannot reset, take a PIN for or learn about someone here", async () => {
    const cookie = await tx(async (db) => {
      const { adminId } = await createSchool(db, { school: "Other School", timeZone: "UTC", adminName: "Olive Other", adminEmail: "olive@other.example" });
      return `keystone_session=${await createAuthSession(db, { id: adminId, role: "school_admin" }, "password")}`;
    });
    expect((await call(resetRoute.POST, { cookie, params: { id: "usr-safety" }, body: {} })).status).toBe(404);
    expect((await call(pinRoute.POST, { cookie, params: { id: "stu-sam" }, body: {} })).status).toBe(404);
  });

  it("a restricted message stays out of the teacher's and the admin's view of the student", async () => {
    const sam = student(await signIn("stu-sam"));
    await sam.tutorRaw((await sam.today()).sessionId!, { intent: "message", message: DISCLOSURE });
    const [enrolled] = await tx((db) => db.enrollments.list({ studentId: "stu-sam", endedAt: null }));
    const room = (await tx((db) => db.classes.get(enrolled.classId)))!;
    for (const who of [room.teacherIds[0], "usr-admin"]) {
      const view = await call(learnerRoute.GET, { cookie: await signIn(who), params: { id: room.id, studentId: "stu-sam" } });
      expect(view.status).toBe(200);
      expect(JSON.stringify(view.data)).not.toContain(DISCLOSURE);
    }
  });

  it("a student cannot open, answer or ask about another student's session", async () => {
    const sam = student(await signIn("stu-sam"));
    const session = await sam.session((await sam.today()).sessionId!);
    const elena = student(await signIn("stu-elena"));
    const cookie = await signIn("stu-elena");
    expect((await call(sessionRoute.GET, { cookie, params: { id: session.id } })).status).toBe(404);
    expect((await elena.respondRaw(session, "any", "1")).status).toBe(404);
    expect((await elena.tutorRaw(session.id, { intent: "message", message: DISCLOSURE, requestId: requestId() })).status).toBe(404);
  });

  it("a demo sign-in stops working when demo mode is off", async () => {
    const cookie = await signIn("usr-safety");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DEMO_MODE", "");
    expect((await call(meRoute.GET, { cookie })).status).toBe(401);
  });

  it("neither a next path nor a CSV cell can be turned against the reader", () => {
    for (const bad of ["//evil.example/learn", "/\\evil.example/learn", "https://evil.example/learn", "/learn/../api/auth/logout", "javascript:alert(1)", "/\t/evil.example"]) {
      expect(safeNext(bad), bad).toBeNull();
    }
    for (const bad of ["=1+1", "+1", "-1", "@SUM(A1)", "\t=1", " =1", "\r=1", "＝1"]) expect(csvCell(bad), bad).toMatch(/^"'/);
  });
});
