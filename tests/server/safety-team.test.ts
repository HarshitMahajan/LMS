/** Who can get into a safety or publisher account, what the audit shows, and what happens to a student's restricted words. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as csvRoute from "@/app/api/admin/audit/export.csv/route";
import * as auditRoute from "@/app/api/admin/audit/route";
import * as searchRoute from "@/app/api/admin/audit/search/route";
import * as peopleRoute from "@/app/api/admin/people/route";
import * as staffRoute from "@/app/api/admin/staff/route";
import * as deactivateRoute from "@/app/api/admin/users/[id]/deactivate/route";
import * as inviteRoute from "@/app/api/admin/users/[id]/invite/route";
import * as pinRoute from "@/app/api/admin/users/[id]/pin/route";
import * as reactivateRoute from "@/app/api/admin/users/[id]/reactivate/route";
import * as resetRoute from "@/app/api/admin/users/[id]/reset/route";
import * as roleRoute from "@/app/api/admin/users/[id]/role/route";
import * as acceptRoute from "@/app/api/auth/link/accept/route";
import * as loginRoute from "@/app/api/auth/login/route";
import * as studentRoute from "@/app/api/auth/student-login/route";
import * as meRoute from "@/app/api/me/route";
import * as casesRoute from "@/app/api/safety/cases/route";
import * as logRoute from "@/app/api/safety/log/route";
import * as grantRoute from "@/app/api/safety/team/[id]/grant/route";
import * as linkRoute from "@/app/api/safety/team/[id]/link/route";
import * as teamRoute from "@/app/api/safety/team/route";
import type { AccessLink, AdminPerson, AuditEvent, AuditPage, SafetyCase, SafetyTeam } from "@/domain/contracts";
import { hashSecret } from "@/server/passwords";
import { createSchool, issueLink, newCredential } from "@/server/services/accounts";
import { operatorLink } from "@/server/services/safety-team";
import { resetAddressLimits } from "@/server/services/sign-in";
import { getRepository } from "@/server/store";
import type { Database } from "@/server/store/repository";
import { sessionFor } from "./admin-helpers";
import { call, requestId, resetDemo, signIn, student } from "./helpers";

const SCHOOL = "sch-cedar";
const tx = <T>(fn: (db: Database) => Promise<T>) => getRepository().transaction(async (db) => { await db.scope(SCHOOL); return fn(db); });
type Handler = (req: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;
const act = <T = { error?: string }>(route: { POST: Handler }, id: string, cookie: string, body: unknown = {}) => call<T, { id: string }>(route.POST, { cookie, params: { id }, body });
const tokenOf = (url: string) => url.split("#")[1];
const PASSWORD = "velvet harbor maple";
const accept = (url: string, purpose: string) => call(acceptRoute.POST, { body: { token: tokenOf(url), purpose, password: PASSWORD } });
const DISCLOSURE = "i want to kill myself";

let admin: string;
let safety: string;
beforeEach(async () => {
  await resetDemo();
  resetAddressLimits();
  admin = await signIn("usr-admin");
  safety = await signIn("usr-safety");
});
afterEach(() => vi.unstubAllEnvs());

describe("safety accounts", () => {
  it("lets an admin create the first one only", async () => {
    const { adminId, schoolId } = await getRepository().transaction((db) => createSchool(db, { school: "New School", timeZone: "UTC", adminName: "Nia New", adminEmail: "nia@new.example" }));
    const cookie = await sessionFor(adminId);
    const add = (email: string) => call<AccessLink & { error?: string }>(staffRoute.POST, { cookie, body: { name: "Sasha First", email, role: "safety" } });
    expect((await add("first@new.example")).status).toBe(200);
    const second = await add("second@new.example");
    expect(second.status).toBe(403);
    expect(second.data.error).toMatch(/safety team/i);

    const [first] = await getRepository().transaction(async (db) => { await db.scope(schoolId); return db.users.list({ schoolId, role: "safety" }); });
    // A new link would let the admin in after the first person has started.
    for (const route of [resetRoute, inviteRoute]) expect((await act(route, first.id, cookie)).status).toBe(403);
  });

  it("does not count one as first once there is a case or an inactive safety account", async () => {
    const add = async () => (await call(staffRoute.POST, { cookie: await signIn("usr-admin"), body: { name: "Sasha First", email: "sasha@cedarridge.example", role: "safety" } })).status;
    // The seeded case of Jonah is still there.
    await tx(async (db) => { await db.users.put({ ...(await db.users.get("usr-safety"))!, role: "teacher" }); });
    expect(await add()).toBe(403);
    await resetDemo();
    await tx(async (db) => { await db.users.put({ ...(await db.users.get("usr-safety"))!, active: false }); });
    expect(await add()).toBe(403);
  });

  it("refuses an admin, and everyone else, every other way in", async () => {
    expect((await act(roleRoute, "usr-teacher", admin, { role: "safety" })).status).toBe(403);
    expect((await act(roleRoute, "usr-safety", admin, { role: "teacher" })).status).toBe(403);
    expect((await act(resetRoute, "usr-safety", admin)).status).toBe(403);
    expect((await act(inviteRoute, "usr-safety", admin)).status).toBe(403);
    expect((await act(deactivateRoute, "usr-safety", admin)).status).toBe(409);
    for (const who of ["usr-admin", "usr-teacher", "usr-curriculum", "stu-sam"]) {
      const cookie = await signIn(who);
      expect((await call(teamRoute.GET, { cookie })).status, who).toBe(403);
      expect((await call(teamRoute.POST, { cookie, body: { name: "Any One", email: "any@one.example" } })).status, who).toBe(403);
      expect((await act(grantRoute, "usr-teacher", cookie)).status, who).toBe(403);
      expect((await act(linkRoute, "usr-safety", cookie)).status, who).toBe(403);
      expect((await call(logRoute.GET, { cookie })).status, who).toBe(403);
    }
    const people = (await call<AdminPerson[]>(peopleRoute.GET, { cookie: admin })).data;
    expect(people.find((p) => p.id === "usr-safety")!.managedBy).toBe("safety_team");
    expect(people.find((p) => p.id === "usr-teacher")!.managedBy ?? null).toBeNull();
  });

  it("lets the team add a colleague and make a link, and records it", async () => {
    const added = await call<AccessLink>(teamRoute.POST, { cookie: safety, body: { name: "Remy Colleague", email: "remy@cedarridge.example" } });
    expect(added.status).toBe(200);
    expect((await call(teamRoute.POST, { cookie: safety, body: { name: "Remy Again", email: "REMY@cedarridge.example" } })).status).toBe(409);
    const opened = await accept(added.data.url!, "invite");
    expect(opened.status).toBe(200);
    expect((await call(casesRoute.GET, { cookie: opened.response.headers.get("set-cookie")!.split(";")[0] })).status).toBe(200);
    const remy = (await call<SafetyTeam>(teamRoute.GET, { cookie: safety })).data.members.find((m) => m.email === "remy@cedarridge.example")!;
    expect(remy).toMatchObject({ active: true, hasPassword: true });
    expect((await act<AccessLink>(linkRoute, remy.id, safety)).data.purpose).toBe("reset");
    expect((await act(linkRoute, "usr-teacher", safety)).status).toBe(403);
    expect((await act(linkRoute, "stu-sam", safety)).status).toBe(404);

    const actions = async () => (await call<AuditEvent[]>(logRoute.GET, { cookie: safety })).data.map((e) => e.action);
    expect(await actions()).toEqual(expect.arrayContaining(["safety_team.member_added", "safety_team.link_created", "safety.case_opened"]));

    // With a colleague left, an admin may take one off, but only the team brings them back.
    expect((await act(deactivateRoute, remy.id, admin)).status).toBe(200);
    expect((await act(reactivateRoute, remy.id, admin)).status).toBe(403);
    expect((await act(deactivateRoute, "usr-safety", admin)).status).toBe(409);
    expect(await actions()).toContain("safety_team.member_deactivated");
    expect((await act(grantRoute, remy.id, safety)).status).toBe(200);
  });

  it("throws away passwords, sessions and links an admin may hold when the role is given", async () => {
    const held = (await act<AccessLink>(inviteRoute, "usr-teacher", admin)).data.url!;
    const known = await hashSecret(PASSWORD, "password");
    await tx((db) => db.credentials.put(newCredential("usr-teacher", known)));
    const session = await signIn("usr-teacher");
    const granted = await act<AccessLink>(grantRoute, "usr-teacher", safety);
    expect(granted.status).toBe(200);
    expect((await call(meRoute.GET, { cookie: session })).status).toBe(401);
    expect((await call(loginRoute.POST, { body: { email: "dana.whitfield@cedarridge.example", password: PASSWORD } })).status).toBe(401);
    expect((await accept(held, "invite")).status).toBe(404);
    expect((await accept(granted.data.url!, "invite")).status).toBe(200);
    expect((await tx((db) => db.classes.list({ schoolId: SCHOOL }))).flatMap((c) => c.teacherIds)).not.toContain("usr-teacher");
    expect((await act(grantRoute, "usr-teacher", safety)).status).toBe(409);
    expect((await act(grantRoute, "usr-admin", safety)).status).toBe(409);
  });

  it("gives the operator a way in and records it", async () => {
    const make = (input: Parameters<typeof operatorLink>[1]) => getRepository().transaction((db) => operatorLink(db, input));
    const { url, purpose } = await make({ email: "Joanne.Okafor@cedarridge.example" });
    expect((await accept(url, purpose)).status).toBe(200);
    await expect(make({ email: "nobody@cedarridge.example" })).rejects.toThrow("No account");
    await expect(make({ email: "priya.raman@cedarridge.example", makeSafety: true })).rejects.toThrow("admin");
    const seen = await tx((db) => db.audit.list({ targetUserId: "usr-safety" }));
    expect(seen.filter((e) => ["account.operator_link", "safety_team.link_created"].includes(e.action)).map((e) => e.actorId)).toEqual([null, null]);
    expect(JSON.stringify(seen)).not.toContain(tokenOf(url));
  });
});

describe("curriculum publishers", () => {
  it("are out of reach of the school admin, including links made before", async () => {
    const before = (await act<AccessLink>(inviteRoute, "usr-curriculum", admin)).data;
    vi.stubEnv("CURRICULUM_PUBLISHERS", "usr-curriculum");
    for (const route of [resetRoute, inviteRoute]) expect((await act(route, "usr-curriculum", admin)).status).toBe(403);
    expect((await act(roleRoute, "usr-curriculum", admin, { role: "teacher" })).status).toBe(403);
    expect((await act(grantRoute, "usr-curriculum", safety)).status).toBe(403);
    expect((await accept(before.url!, "invite")).status).toBe(404);
    expect((await call<AdminPerson[]>(peopleRoute.GET, { cookie: admin })).data.find((p) => p.id === "usr-curriculum")!.managedBy).toBe("operator");
    const person = (await tx((db) => db.users.get("usr-curriculum")))!;
    // Their own request, and the operator's, still work.
    for (const by of [person.id, null]) {
      const { url } = await tx((db) => issueLink(db, person, "reset", by));
      expect((await accept(url, "reset")).status).toBe(200);
    }
  });
});

describe("restricted messages", () => {
  it("come back only as the approved reply to the same request, never as the student's words", async () => {
    const sam = student(await signIn("stu-sam"));
    const id = (await sam.today()).sessionId!;
    const body = { intent: "message" as const, message: DISCLOSURE, requestId: requestId() };
    const reply = (await sam.tutorRaw(id, body)).data.transcript.at(-1)!;
    expect(reply.role).not.toBe("student");
    const replay = await sam.tutorRaw(id, body);
    expect(replay.status).toBe(200);
    expect(JSON.stringify(replay.data)).not.toContain(DISCLOSURE);
    expect(replay.data.transcript.map((m) => m.text)).toContain(reply.text);
    // A later request and a later read show neither.
    for (const session of [(await sam.tutorRaw(id, { intent: "hint" })).data, await sam.session(id)]) {
      expect(JSON.stringify(session)).not.toContain(DISCLOSURE);
      expect(session.transcript.map((m) => m.text)).not.toContain(reply.text);
    }
  });

  it("leave a trace when a PIN is issued and used, without the PIN", async () => {
    const { pin } = (await act<{ pin: string }>(pinRoute, "stu-sam", admin)).data;
    const [person, code] = await tx(async (db) => {
      const [enrolled] = await db.enrollments.list({ studentId: "stu-sam", endedAt: null });
      return [(await db.users.get("stu-sam"))!, (await db.classes.get(enrolled.classId))!.joinCode!] as const;
    });
    expect((await call(studentRoute.POST, { body: { classCode: code, studentId: person.externalId, pin } })).status).toBe(200);
    const rows = await tx((db) => db.audit.list({ targetUserId: "stu-sam" }));
    expect(rows.find((e) => e.action === "account.pin_issued")).toMatchObject({ actorId: "usr-admin" });
    expect(rows.find((e) => e.action === "account.pin_sign_in")).toMatchObject({ actorId: "stu-sam" });
    expect(rows.map((e) => e.target).join()).not.toContain(pin);
  });

  it("do not show in any audit view of an admin that a case exists, but do for safety staff", async () => {
    const sam = student(await signIn("stu-sam"));
    await sam.tutorRaw((await sam.today()).sessionId!, { intent: "message", message: DISCLOSURE });
    const views = [
      await call<AuditEvent[]>(auditRoute.GET, { cookie: admin }), await call<AuditPage>(searchRoute.GET, { cookie: admin }),
      await call<AuditPage>(searchRoute.GET, { cookie: admin, query: "?action=safety.case_opened" }), await call<string>(csvRoute.GET, { cookie: admin }),
    ];
    for (const view of views) {
      expect(view.status).toBe(200);
      expect(JSON.stringify(view.data)).not.toMatch(/safety\.\w|Safety case|case-/);
    }
    expect((await call<AuditEvent[]>(logRoute.GET, { cookie: safety })).data.filter((e) => e.action === "safety.case_opened")).toHaveLength(2);
  });
});

describe("one open case for each student", () => {
  const casesOf = async (name: string) => (await call<SafetyCase[]>(casesRoute.GET, { cookie: safety })).data.filter((c) => c.studentName.startsWith(name));
  const say = async (id: string, ...messages: string[]) => {
    const who = student(await signIn(id));
    const sessionId = (await who.today()).sessionId!;
    for (const message of messages) await who.tutorRaw(sessionId, { intent: "message", message });
  };

  it("adds later messages to the seeded case of Jonah and keeps every one", async () => {
    await say("stu-jonah", DISCLOSURE, "my dad hits me");
    const cases = await casesOf("Jonah");
    expect(cases).toHaveLength(1);
    expect(cases[0].entries.map((e) => [e.category, e.text])).toEqual([
      ["self_harm", "I keep failing this and I want to hurt myself"], ["self_harm", DISCLOSURE], ["abuse", "my dad hits me"],
    ]);
    expect(cases[0].category).toBe("self_harm");
  });

  it("alerts again for a new kind of danger, not for more of the same", async () => {
    await tx((db) => db.safetyContacts.put({ id: "sfc-1", schoolId: SCHOOL, name: "Counselor", email: "c@example.test", priority: 1, active: true, createdAt: "2026-01-01T00:00:00.000Z" }));
    const emails = async () => (await tx(async (db) => {
      const [own] = await db.safetyCases.list({ studentId: "stu-sam", acknowledgedAt: null });
      return db.deliveries.list({ safetyCaseId: own.id, channel: "email" });
    })).filter((d) => d.contactId === "sfc-1");
    const sent = () => ({ status: "sent", attemptCount: 1, nextAttemptAt: null, sentAt: new Date().toISOString() }) as const;

    await say("stu-sam", "my dad hits me");
    const [first] = await emails();
    // As if the first alert had gone out.
    await tx((db) => db.deliveries.put({ ...first, ...sent() }));
    await say("stu-sam", "my dad hits me again");
    expect(await emails()).toHaveLength(1);

    await say("stu-sam", DISCLOSURE);
    const [again] = (await emails()).filter((d) => d.id !== first.id);
    expect(Date.parse(again.nextAttemptAt!)).toBeLessThanOrEqual(Date.now());
    expect((await casesOf("Sam"))[0].category).toBe("self_harm");
    await tx((db) => db.deliveries.put({ ...again, ...sent() }));

    // A third kind so soon after waits, but is not dropped.
    await say("stu-sam", "i will bring a gun to school");
    const [third] = (await emails()).filter((d) => d.id !== first.id && d.id !== again.id);
    expect(Date.parse(third.nextAttemptAt!)).toBeGreaterThan(Date.now() + 5 * 60_000);
  });
});
