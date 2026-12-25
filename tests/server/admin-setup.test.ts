/** Setting a school up from empty, through the real route handlers. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as authorizationRevoke from "@/app/api/admin/authorizations/[id]/revoke/route";
import * as authorizationsRoute from "@/app/api/admin/authorizations/route";
import * as archiveRoute from "@/app/api/admin/classes/[id]/archive/route";
import * as codeRoute from "@/app/api/admin/classes/[id]/join-code/route";
import * as pinsRoute from "@/app/api/admin/classes/[id]/pins/route";
import * as classRoute from "@/app/api/admin/classes/[id]/route";
import * as classesRoute from "@/app/api/admin/classes/route";
import * as peopleRoute from "@/app/api/admin/people/route";
import * as commitRoute from "@/app/api/admin/rosters/commit/route";
import * as previewRoute from "@/app/api/admin/rosters/preview/route";
import * as contactRoute from "@/app/api/admin/safety-contacts/[id]/route";
import * as orderRoute from "@/app/api/admin/safety-contacts/order/route";
import * as contactsRoute from "@/app/api/admin/safety-contacts/route";
import * as schoolRoute from "@/app/api/admin/school/route";
import * as setupRoute from "@/app/api/admin/setup/route";
import * as staffRoute from "@/app/api/admin/staff/route";
import * as accommodationsRoute from "@/app/api/admin/users/[id]/accommodations/route";
import * as deactivateRoute from "@/app/api/admin/users/[id]/deactivate/route";
import * as inviteRoute from "@/app/api/admin/users/[id]/invite/route";
import * as pinRoute from "@/app/api/admin/users/[id]/pin/route";
import * as reactivateRoute from "@/app/api/admin/users/[id]/reactivate/route";
import * as resetRoute from "@/app/api/admin/users/[id]/reset/route";
import * as roleRoute from "@/app/api/admin/users/[id]/role/route";
import * as transferRoute from "@/app/api/admin/users/[id]/transfer/route";
import * as teacherClassRoute from "@/app/api/classes/[id]/route";
import * as meRoute from "@/app/api/me/route";
import * as C from "@/domain/contracts";
import { getRepository } from "@/server/store";
import type { UserRecord } from "@/server/store/types";
import { sessionFor } from "./admin-helpers";
import { call, resetDemo, signIn } from "./helpers";

type Id = { id: string };
const person = (id: string, schoolId: string, role: UserRecord["role"], extra: Partial<UserRecord> = {}): UserRecord => ({
  id, schoolId, name: `Test ${id}`, role, email: role === "student" ? null : `${id}@school.example`, grade: role === "student" ? 6 : null,
  externalId: role === "student" ? id : null, active: true, accommodations: [], ...extra,
});

let admin = "";
/** A fresh school per test: on Postgres the demo reset leaves other schools alone. */
let serial = 0;
let schoolId = "";
let adminId = "";
beforeEach(async () => {
  schoolId = `sch-new-${++serial}`;
  adminId = `usr-new-admin-${serial}`;
  await resetDemo();
  await getRepository().transaction(async (db) => {
    await db.schools.put({ id: schoolId, name: "New School", timeZone: "America/Denver" });
    await db.users.put(person(adminId, schoolId, "school_admin"));
  });
  admin = await sessionFor(adminId);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const setup = async (cookie = admin) => C.setupSchema.parse((await call(setupRoute.GET, { cookie })).data);
const done = async (cookie = admin) => (await setup(cookie)).items.filter((i) => i.done).map((i) => i.id);
const settings = async () => C.schoolSettingsSchema.parse((await call(schoolRoute.GET, { cookie: admin })).data);
const newClass = (body: Partial<C.ClassBody> = {}, cookie = admin) =>
  call<C.AdminClass & { error?: string }>(classesRoute.POST, { cookie, body: { name: "Math 6A", grade: 6, period: "1", teacherIds: [], ...body } });
const act = <T = unknown>(route: { POST: Parameters<typeof call<T, Id>>[0] }, id: string, body: unknown = {}, cookie = admin) =>
  call<T, Id>(route.POST, { cookie, params: { id }, body });
const store = <T>(fn: Parameters<ReturnType<typeof getRepository>["transaction"]>[0]) => getRepository().transaction(fn) as Promise<T>;

describe("a school set up from empty", () => {
  it("goes from nothing to a working class with only admin actions", async () => {
    const empty = await setup();
    expect(empty.complete).toBe(false);
    expect(await done()).toEqual([]);

    const agreement = { kind: "school_agreement", grantedByName: "Pat Rivera", documentRef: "Drive folder 12", grantedAt: "2025-01-01" };
    expect((await call(authorizationsRoute.POST, { cookie: admin, body: agreement })).status).toBe(200);
    const link = C.accessLinkSchema.parse((await call(staffRoute.POST, { cookie: admin, body: { name: "Tess Moore", email: " Tess@School.example ", role: "teacher" } })).data);
    expect(link).toMatchObject({ email: "tess@school.example", purpose: "invite", emailed: false, emailConfigured: false });
    const people = async () => C.adminPersonSchema.array().parse((await call(peopleRoute.GET, { cookie: admin })).data);
    const teacher = (await people()).find((p) => p.email === "tess@school.example")!;
    expect(teacher.signIn).toBe("invited");

    const room = C.adminClassSchema.parse((await newClass({ teacherIds: [teacher.id] })).data);
    expect(room.joinCode).toMatch(/^[BCDFGHJKMNPQRSTVWXZ2-9]{6}$/);
    expect(await done()).toEqual(["agreement", "class", "teacher"]);

    const csv = "external_id,name,grade,status\nN1,Ari Stone,6,active\nN2,Bo Lane,6,active\n";
    const preview = (await call<C.RosterPreview>(previewRoute.POST, { cookie: admin, body: { classId: room.id, csv } })).data;
    expect((await call(commitRoute.POST, { cookie: admin, body: { importId: preview.importId } })).data).toMatchObject({ created: 2 });
    const contact = { name: "Sam Counselor", email: "sam@school.example" };
    expect((await call(contactsRoute.POST, { cookie: admin, body: contact })).status).toBe(200);
    expect((await setup()).items.find((i) => i.id === "pins")).toMatchObject({ done: false, detail: "2 students have no PIN. Print sign-in cards for the class." });

    const cards = C.signInCardsSchema.parse((await act(pinsRoute, room.id)).data);
    expect(cards).toMatchObject({ schoolName: "New School", className: "Math 6A", joinCode: room.joinCode });
    expect(cards.cards.map((c) => c.name)).toEqual(["Ari Stone", "Bo Lane"]);
    expect(cards.cards.every((c) => /^\d{6}$/.test(c.pin))).toBe(true);
    expect((await setup()).complete).toBe(true);
    expect((await people()).filter((p) => p.role === "student").every((p) => p.signIn === "ready")).toBe(true);
  });

  it("refuses other roles, and other schools' records, on every admin route", async () => {
    const teacher = await signIn("usr-teacher");
    const keira = await signIn("stu-keira");
    const reads = [setupRoute.GET, classesRoute.GET, schoolRoute.GET, peopleRoute.GET];
    for (const route of reads) {
      expect((await call(route)).status).toBe(401);
      for (const cookie of [teacher, keira]) expect((await call(route, { cookie })).status).toBe(403);
    }
    const classBody = { name: "Mine now", grade: 6, period: "", teacherIds: [] };
    const contact = { name: "Any Body", email: "any@school.example" };
    const mine = (await call<C.SchoolSettings>(contactsRoute.POST, { cookie: admin, body: contact })).data.safetyContacts[0];
    const cedar = await signIn("usr-admin");
    // [route, id owned by the other school, body]: a teacher is refused by role, the other school's admin sees nothing.
    const targets = [
      [classRoute, "cls-math6", classBody], [archiveRoute, "cls-math6", {}], [codeRoute, "cls-math6", {}],
      [deactivateRoute, "stu-ana", {}], [reactivateRoute, "stu-lena", {}], [pinRoute, "stu-ana", {}], [inviteRoute, "usr-teacher", {}],
      [resetRoute, "usr-teacher", {}], [roleRoute, "usr-teacher", { role: "safety" }], [transferRoute, "stu-ana", { classId: "cls-math7" }],
      [accommodationsRoute, "stu-ana", { accommodations: [] }],
    ] as const;
    for (const [route, id, body] of targets) {
      expect((await act(route, id, body, teacher)).status, id).toBe(403);
      expect((await act(route, id, body, admin)).status, id).toBe(404);
    }
    expect((await act(pinsRoute, "cls-math6", {}, admin)).status).toBe(404);
    expect((await act(contactRoute, mine.id, contact, cedar)).status).toBe(404);
    for (const [route, body] of [[staffRoute, { ...contact, role: "teacher" }], [contactsRoute, contact], [classesRoute, classBody], [schoolRoute, { name: "Hacked", timeZone: "UTC" }]] as const) {
      expect((await call(route.POST, { cookie: teacher, body })).status).toBe(403);
    }
    expect((await newClass({ teacherIds: ["usr-teacher"] })).status).toBe(400);
  });
});

describe("classes", () => {
  it("edits teachers with immediate effect and rejects anyone who is not an active teacher", async () => {
    const cedar = await signIn("usr-admin");
    const second = await signIn("usr-teacher-2");
    const see = () => call(teacherClassRoute.GET, { cookie: second, params: { id: "cls-math6" } });
    expect((await see()).status).toBe(403);
    const body = { name: "Math 6 Blue", grade: 6, period: "Period 4", teacherIds: ["usr-teacher", "usr-teacher-2"] };
    expect((await act<C.AdminClass>(classRoute, "cls-math6", body, cedar)).data).toMatchObject({ name: "Math 6 Blue", teachers: [{ id: "usr-teacher" }, { id: "usr-teacher-2" }] });
    expect((await see()).status).toBe(200);
    await act(classRoute, "cls-math6", { ...body, teacherIds: ["usr-teacher"] }, cedar);
    expect((await see()).status).toBe(403);
    for (const id of ["usr-admin", "stu-ana", "nobody"]) expect((await act(classRoute, "cls-math6", { ...body, teacherIds: [id] }, cedar)).status).toBe(400);
    expect((await act(classRoute, "cls-math6", { ...body, grade: 11 }, cedar)).status).toBe(400);
  });

  it("changes the join code, and archiving ends access but keeps the work", async () => {
    const cedar = await signIn("usr-admin");
    const teacher = await signIn("usr-teacher");
    const before = await store<number>(async (db) => (await db.responses.list({ classId: "cls-math6" })).length);
    const changed = (await act<C.AdminClass>(codeRoute, "cls-math6", {}, cedar)).data.joinCode;
    expect(changed).toMatch(/^[A-Z2-9]{6}$/);
    expect(changed).not.toBe("CEDAR6");
    expect((await act<C.AdminClass>(archiveRoute, "cls-math6", {}, cedar)).data).toMatchObject({ joinCode: null, students: 0, teachers: [] });
    expect([403, 404]).toContain((await call(teacherClassRoute.GET, { cookie: teacher, params: { id: "cls-math6" } })).status);
    expect((await act(archiveRoute, "cls-math6", {}, cedar)).status).toBe(409);
    expect((await act(pinsRoute, "cls-math6", {}, cedar)).status).toBe(404);
    expect((await call(previewRoute.POST, { cookie: cedar, body: { classId: "cls-math6", csv: "external_id,name,grade,status" } })).status).toBe(409);
    await store(async (db) => {
      expect(await db.responses.list({ classId: "cls-math6" })).toHaveLength(before);
      const past = await db.enrollments.list({ classId: "cls-math6" });
      expect(past.length).toBeGreaterThan(5);
      expect(past.every((e) => e.endedAt)).toBe(true);
      expect((await db.audit.list({ action: "class.teacher_removed" })).map((a) => a.targetUserId)).toContain("usr-teacher");
    });
  });

  it("lets a teacher print cards for their own class only, and replaces the old PINs", async () => {
    const own = await act<C.SignInCards>(pinsRoute, "cls-math6", {}, await signIn("usr-teacher"));
    expect(own.status).toBe(200);
    const old = await store<string>(async (db) => (await db.credentials.get("stu-ana"))!.secretHash);
    expect((await act(pinsRoute, "cls-math6", {}, await signIn("usr-teacher-2"))).status).toBe(403);
    await act(pinsRoute, "cls-math6", {}, await signIn("usr-admin"));
    expect(await store<string>(async (db) => (await db.credentials.get("stu-ana"))!.secretHash)).not.toBe(old);
    expect((await newClass()).status).toBe(200);
    const empty = (await call<C.AdminClass[]>(classesRoute.GET, { cookie: admin })).data[0];
    expect((await act(pinsRoute, empty.id)).status).toBe(409);
  });
});

describe("staff", () => {
  const add = (email: string, role = "teacher") => call<C.AccessLink & { error?: string }>(staffRoute.POST, { cookie: admin, body: { name: "New Person", email, role } });
  const idOf = (email: string) => store<string>(async (db) => (await db.users.list({ email }))[0].id);

  it("keeps emails unique across schools and cannot create students", async () => {
    expect((await add("one@school.example")).status).toBe(200);
    expect((await add("ONE@school.example")).status).toBe(409);
    const taken = await store<string>(async (db) => (await db.users.get("usr-teacher"))!.email!);
    expect((await add(taken)).status).toBe(409);
    expect((await add("two@school.example", "student")).status).toBe(400);
    expect((await add("not-an-email")).status).toBe(400);
  });

  it("reports honestly whether the link was emailed", async () => {
    vi.stubEnv("RESEND_API_KEY", "test");
    vi.stubEnv("EMAIL_FROM", "Keystone <no-reply@school.example>");
    vi.stubEnv("APP_URL", "https://app.example");
    const send = vi.fn(async (...args: [string, RequestInit]) => (args.length ? Response.json({ id: "em_1" }) : Response.error()));
    vi.stubGlobal("fetch", send);
    expect((await add("mail@school.example")).data).toMatchObject({ emailConfigured: true, emailed: true });
    expect(JSON.parse(send.mock.calls[0][1].body as string).text).toContain("https://app.example/invite");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ name: "validation_error" }, { status: 422 })));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failed = (await act<C.AccessLink>(inviteRoute, await idOf("mail@school.example"))).data;
    expect(failed).toMatchObject({ emailConfigured: true, emailed: false });
    expect(failed.url).toContain("/invite");
  });

  it("offers a reset, not an invite, once a password exists; never a link for students", async () => {
    await add("set@school.example");
    const id = await idOf("set@school.example");
    await store((db) => db.credentials.put({ id, secretHash: "x", mustChange: false, failedAttempts: 0, lockedUntil: null, updatedAt: "2026-01-01T00:00:00.000Z" }));
    expect((await act(inviteRoute, id)).status).toBe(409);
    expect((await act<C.AccessLink>(resetRoute, id)).data.purpose).toBe("reset");
    expect((await act(resetRoute, "stu-ana", {}, await signIn("usr-admin"))).status).toBe(409);
  });

  it("protects the admin's own account and the last admin, and cuts access on demotion", async () => {
    expect((await act(deactivateRoute, adminId)).status).toBe(409);
    expect((await act(roleRoute, adminId, { role: "teacher" })).status).toBe(409);
    await store((db) => db.users.put(person("usr-second", schoolId, "school_admin")));
    const second = await sessionFor("usr-second");
    expect((await act(roleRoute, "usr-second", { role: "teacher" })).status).toBe(200);
    expect((await call(meRoute.GET, { cookie: second })).status).toBe(401);
    expect((await call(setupRoute.GET, { cookie: await sessionFor("usr-second") })).status).toBe(403);

    const cedar = await signIn("usr-admin");
    expect((await act(roleRoute, "usr-teacher", { role: "curriculum" }, cedar)).status).toBe(200);
    await store(async (db) => expect((await db.classes.get("cls-math6"))!.teacherIds).toEqual([]));
    expect((await act(roleRoute, "stu-ana", { role: "teacher" }, cedar)).status).toBe(409);
  });

  it("deactivates and cancels unused links, then reactivates", async () => {
    await add("gone@school.example");
    const id = await idOf("gone@school.example");
    expect((await act(deactivateRoute, id)).status).toBe(200);
    await store(async (db) => expect(await db.accountTokens.list({ userId: id })).toHaveLength(0));
    expect((await act(inviteRoute, id)).status).toBe(409);
    expect((await act<C.User>(reactivateRoute, id)).data.active).toBe(true);
    expect((await act(inviteRoute, id)).status).toBe(200);
  });
});

describe("students", () => {
  it("transfers with open work and keeps finished work where it was done", async () => {
    const cedar = await signIn("usr-admin");
    const closed = await store<string[]>(async (db) => (await db.sessions.list({ studentId: "stu-chloe", closed: true })).map((s) => s.id));
    expect(closed.length).toBeGreaterThan(0);
    expect((await act<C.User>(transferRoute, "stu-chloe", { classId: "cls-math7" }, cedar)).data.classIds).toEqual(["cls-math7"]);
    await store(async (db) => {
      const sessions = await db.sessions.list({ studentId: "stu-chloe" });
      for (const s of sessions) expect(s.classId, s.id).toBe(s.closed ? "cls-math6" : "cls-math7");
      const enrollments = await db.enrollments.list({ studentId: "stu-chloe" });
      expect(enrollments.map((e) => [e.classId, Boolean(e.endedAt)])).toEqual([["cls-math6", true], ["cls-math7", false]]);
      for (const f of await db.flags.list({ studentId: "stu-chloe" })) if (f.status !== "resolved") expect(f.classId).toBe("cls-math7");
    });
    // Repeating it changes nothing, and a class in another school is not a destination.
    await act(transferRoute, "stu-chloe", { classId: "cls-math7" }, cedar);
    await store(async (db) => expect(await db.enrollments.list({ studentId: "stu-chloe" })).toHaveLength(2));
    const other = (await newClass()).data;
    expect((await act(transferRoute, "stu-chloe", { classId: other.id }, cedar)).status).toBe(404);
    expect((await act(transferRoute, "usr-teacher", { classId: "cls-math7" }, cedar)).status).toBe(409);
  });

  it("issues one PIN, and only for an active student", async () => {
    const cedar = await signIn("usr-admin");
    expect((await act<{ pin: string }>(pinRoute, "stu-ana", {}, cedar)).data.pin).toMatch(/^\d{6}$/);
    expect((await act(pinRoute, "usr-teacher", {}, cedar)).status).toBe(409);
    await act(deactivateRoute, "stu-ana", {}, cedar);
    expect((await act(pinRoute, "stu-ana", {}, cedar)).status).toBe(409);
  });

  it("records accommodations without putting them in the log", async () => {
    const cedar = await signIn("usr-admin");
    const chosen = ["Large text", "Extended breaks"];
    expect((await act(accommodationsRoute, "stu-ana", { accommodations: chosen }, cedar)).data).toEqual({ accommodations: chosen });
    expect((await act(accommodationsRoute, "stu-ana", { accommodations: ["Answers shown"] }, cedar)).status).toBe(400);
    await store(async (db) => {
      expect((await db.users.get("stu-ana"))!.accommodations).toEqual(chosen);
      const [entry] = await db.audit.list({ action: "student.accommodations_changed" });
      expect(entry).toMatchObject({ actorId: "usr-admin", targetUserId: "stu-ana", target: "2 accommodations on record" });
    });
  });
});

describe("school settings", () => {
  it("accepts named time zones only", async () => {
    const save = (timeZone: string) => call(schoolRoute.POST, { cookie: admin, body: { name: "Renamed School", timeZone } });
    expect((await save("Asia/Kolkata")).status).toBe(200);
    expect(await settings()).toMatchObject({ name: "Renamed School", timeZone: "Asia/Kolkata" });
    for (const zone of ["", "+05:30", "Mars/Olympus", "EST"]) expect((await save(zone)).status, zone).toBe(400);
  });

  it("keeps an ordered safety contact list", async () => {
    for (const name of ["First Adult", "Second Adult", "Third Adult"]) {
      await call(contactsRoute.POST, { cookie: admin, body: { name, email: `${name.split(" ")[0]}@school.example` } });
    }
    const list = (await settings()).safetyContacts;
    expect(list.map((c) => c.priority)).toEqual([1, 2, 3]);
    expect((await call(contactsRoute.POST, { cookie: admin, body: { name: "Again", email: "FIRST@school.example" } })).status).toBe(409);
    const order = [list[2].id, list[0].id, list[1].id];
    await call(orderRoute.POST, { cookie: admin, body: { ids: order } });
    expect((await settings()).safetyContacts.map((c) => c.id)).toEqual(order);
    expect((await call(orderRoute.POST, { cookie: admin, body: { ids: order.slice(1) } })).status).toBe(409);
    for (const c of list) await act(contactRoute, c.id, { name: c.name, email: c.email, active: false });
    expect(await done()).not.toContain("safety_contact");
  });

  it("tracks when an authorization is in force", async () => {
    const add = (body: object) => call<C.SchoolSettings>(authorizationsRoute.POST, { cookie: admin, body: { kind: "school_agreement", grantedByName: "Pat Rivera", documentRef: "File 1", grantedAt: "2025-01-01", ...body } });
    expect((await add({ expiresAt: "2025-06-01" })).data.authorizations[0].status).toBe("expired");
    expect((await add({ grantedAt: "2099-01-01" })).data.authorizations[0].status).toBe("upcoming");
    expect(await done()).not.toContain("agreement");
    const active = (await add({})).data.authorizations.find((a) => a.status === "active")!;
    expect(await done()).toContain("agreement");
    expect((await act(authorizationRevoke, active.id, {}, await signIn("usr-admin"))).status).toBe(404);
    await act(authorizationRevoke, active.id);
    expect(await done()).not.toContain("agreement");
    expect((await add({ expiresAt: "2024-01-01" })).status).toBe(400);
    expect((await add({ kind: "guardian_consent" })).status).toBe(400);
    expect((await add({ kind: "guardian_consent", subjectUserId: "stu-ana" })).status).toBe(404);
    expect((await add({ kind: "guardian_consent", subjectUserId: adminId })).status).toBe(400);
  });
});
