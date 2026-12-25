/** Real sign-in: sessions, passwords, PINs, links, own account, cross-site requests and school setup. */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as accountRoute from "@/app/api/auth/account/route";
import * as changeRoute from "@/app/api/auth/change-password/route";
import * as demoRoute from "@/app/api/auth/demo-login/route";
import * as forgotRoute from "@/app/api/auth/forgot-password/route";
import * as linkRoute from "@/app/api/auth/link/route";
import * as acceptRoute from "@/app/api/auth/link/accept/route";
import * as loginRoute from "@/app/api/auth/login/route";
import * as everywhereRoute from "@/app/api/auth/logout-everywhere/route";
import * as logoutRoute from "@/app/api/auth/logout/route";
import * as studentRoute from "@/app/api/auth/student-login/route";
import * as meRoute from "@/app/api/me/route";
import { accountSchema, type Account, type Me } from "@/domain/contracts";
import { destination, safeNext } from "@/features/auth/paths";
import { proxy } from "@/proxy";
import { createAuthSession, hashToken } from "@/server/auth";
import { checkPassword, hashSecret, newPin, verifySecret } from "@/server/passwords";
import { createInvite, createReset, createSchool, issueClassPins, issueStudentPin, newCredential, revokeSessions } from "@/server/services/accounts";
import { ADDRESS_LIMIT, REFUSED, resetAddressLimits } from "@/server/services/sign-in";
import { getRepository } from "@/server/store";
import type { Database } from "@/server/store/repository";
import type { UserRecord } from "@/server/store/types";
import { call, resetDemo, signIn } from "./helpers";

const pending: Promise<unknown>[] = [];
vi.mock("next/server", async (original) => ({ ...(await original<object>()), after: (job: () => Promise<unknown>) => void pending.push(job()) }));

const PASSWORD = "copper lantern orbit";
const NEXT_PASSWORD = "velvet harbor maple";
const TEACHER = "usr-teacher";
const KEIRA = "stu-keira";
const tx = <T>(fn: (db: Database) => Promise<T>) => getRepository().transaction(fn);
const user = (id: string) => tx(async (db) => (await db.users.get(id))!);
const as = async <T>(id: string, fn: (db: Database, actor: UserRecord) => Promise<T>) => tx(async (db) => fn(db, (await db.users.get(id))!));
const cookieOf = (response: Response) => response.headers.get("set-cookie")!.split(";")[0];
const tokenOf = (url: string) => url.split("#")[1];

let teacherHash: string;
let email: string;
beforeEach(async () => {
  await resetDemo();
  resetAddressLimits();
  teacherHash ??= await hashSecret(PASSWORD, "password");
  email = (await user(TEACHER)).email!;
  await tx((db) => db.credentials.put(newCredential(TEACHER, teacherHash)));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const login = (password = PASSWORD, address = email) => call<Me & { error?: string }>(loginRoute.POST, { body: { email: address, password } });
const loginCookie = async () => cookieOf((await login()).response);
const me = async (cookie: string) => (await call(meRoute.GET, { cookie })).status;
const pinLogin = (body: { classCode: string; studentId: string; pin: string }) => call<Me & { error?: string }>(studentRoute.POST, { body });
const travel = (ms: number) => {
  if (!vi.isFakeTimers()) vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(Date.now() + ms);
};
const HOUR = 3_600_000;

describe("sessions", () => {
  it("stores only a hash of the token and sets a locked-down cookie", async () => {
    const { response } = await login();
    const header = response.headers.get("set-cookie")!;
    expect(header).toMatch(/^keystone_session=[\w-]{43}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=43200$/);
    const token = cookieOf(response).split("=")[1];
    const sessions = await tx((db) => db.authSessions.list({ userId: TEACHER }));
    expect(sessions.map((s) => s.id)).toContain(hashToken(token));
    expect(JSON.stringify(sessions)).not.toContain(token);
  });

  it("uses a Secure __Host- cookie on https and ignores the plain one there", async () => {
    const request = (headers: Record<string, string>, body?: unknown) =>
      new Request("http://localhost/api/x", { method: body ? "POST" : "GET", headers: { "x-forwarded-proto": "https", ...headers }, body: body ? JSON.stringify(body) : undefined });
    const context = { params: Promise.resolve({}) };
    const response = await loginRoute.POST(request({}, { email, password: PASSWORD }), context);
    expect(response.headers.get("set-cookie")).toMatch(/^__Host-keystone_session=.*; Secure;/);
    const cookie = cookieOf(response);
    expect((await meRoute.GET(request({ cookie }), context)).status).toBe(200);
    expect((await meRoute.GET(request({ cookie: cookie.replace("__Host-", "") }), context)).status).toBe(401);
  });

  it("expires after 12 hours for staff and 8 for students", async () => {
    const teacher = await loginCookie();
    const student = `keystone_session=${await tx((db) => createAuthSession(db, { id: KEIRA, role: "student" }, "student_pin"))}`;
    travel(8 * HOUR - 60_000);
    expect([await me(teacher), await me(student)]).toEqual([200, 200]);
    travel(120_000);
    expect([await me(teacher), await me(student)]).toEqual([200, 401]);
    travel(4 * HOUR);
    expect(await me(teacher)).toBe(401);
  });

  it("ends on sign-out, on deactivation and for made-up tokens", async () => {
    const first = await loginCookie();
    const second = await loginCookie();
    const { response } = await call(logoutRoute.POST, { cookie: first, body: {} });
    expect(response.headers.get("set-cookie")).toContain("Max-Age=0");
    expect([await me(first), await me(second)]).toEqual([401, 200]);
    await tx(async (db) => db.users.put({ ...(await db.users.get(TEACHER))!, active: false }));
    expect(await me(second)).toBe(401);
    expect(await me("keystone_session=made-up")).toBe(401);
    // The stored id is not a usable token.
    expect(await me(`keystone_session=${hashToken("made-up")}`)).toBe(401);
  });

  it("replaces the session this browser already had", async () => {
    const first = await loginCookie();
    await call(loginRoute.POST, { cookie: first, body: { email, password: PASSWORD } });
    expect(await me(first)).toBe(401);
  });

  it("keeps real sessions working when demo mode is off, and only those", async () => {
    const real = await loginCookie();
    const demo = await signIn(TEACHER);
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DEMO_MODE", "false");
    expect([await me(real), await me(demo)]).toEqual([200, 401]);
    expect((await login()).status).toBe(200);
    expect((await call(demoRoute.POST, { body: { userId: TEACHER } })).status).toBe(403);
  });

  it("never lets demo sign-in open an account in a real school", async () => {
    const { adminId } = await tx((db) => createSchool(db, { school: "Real School", timeZone: "America/Chicago", adminName: "Rae Admin", adminEmail: "rae@real.example" }));
    expect((await call(demoRoute.POST, { body: { userId: adminId } })).status).toBe(401);
  });
});

describe("staff passwords", () => {
  it("signs in with any email casing and returns who it is", async () => {
    const { status, data } = await login(PASSWORD, ` ${email.toUpperCase()} `);
    expect(status).toBe(200);
    expect(data.user.id).toBe(TEACHER);
  });

  it("gives the same answer for every kind of failure", async () => {
    await tx(async (db) => {
      const inactive = (await db.users.get("usr-teacher-2"))!;
      await db.users.put({ ...inactive, active: false });
      await db.credentials.put(newCredential(inactive.id, teacherHash));
      await db.users.put({ ...(await db.users.get(KEIRA))!, email: "keira@students.example" });
      await db.credentials.put(newCredential(KEIRA, teacherHash));
    });
    const tries = [
      login("wrong password here"),
      login(PASSWORD, "nobody@example.org"),
      login(PASSWORD, (await user("usr-admin")).email!), // no password set
      login(PASSWORD, (await user("usr-teacher-2")).email!), // deactivated
      login(PASSWORD, "keira@students.example"), // students use a PIN
    ];
    for (const { status, data, response } of await Promise.all(tries)) {
      expect([status, data.error]).toEqual([401, REFUSED.password]);
      expect(response.headers.get("set-cookie")).toBeNull();
    }
  });

  it("locks after 5 failures, longer each time, and clears after a success", async () => {
    const fail = async (times: number) => {
      for (let i = 0; i < times; i++) expect((await login("wrong password here")).status).toBe(401);
    };
    await fail(5);
    expect(await login()).toMatchObject({ status: 401, data: { error: REFUSED.password } });
    travel(15 * 60_000 + 1000);
    await fail(5);
    travel(16 * 60_000);
    expect((await login()).status).toBe(401);
    travel(15 * 60_000);
    expect((await login()).status).toBe(200);
    expect(await tx((db) => db.credentials.get(TEACHER))).toMatchObject({ failedAttempts: 0, lockedUntil: null });
  });

  it("does not let parallel guesses get past the lock", async () => {
    const results = await Promise.all(Array.from({ length: 8 }, () => login("wrong password here")));
    expect(results.map((r) => r.status)).toEqual(Array(8).fill(401));
    // Counting stops at the lock, and the right password is then refused too.
    expect(await tx((db) => db.credentials.get(TEACHER))).toMatchObject({ failedAttempts: 5 });
    expect((await login()).status).toBe(401);
  });

  it("limits failures from one address across accounts", async () => {
    vi.stubEnv("TRUSTED_PROXY_HOPS", "1");
    const from = (address: string, password: string) => {
      const headers = { "content-type": "application/json", "x-forwarded-for": `1.1.1.1, ${address}` };
      return loginRoute.POST(new Request("http://localhost/x", { method: "POST", headers, body: JSON.stringify({ email, password }) }), { params: Promise.resolve({}) });
    };
    await tx((db) => db.credentials.delete(TEACHER));
    await Promise.all(Array.from({ length: ADDRESS_LIMIT.password }, () => from("9.9.9.9", "wrong")));
    await tx((db) => db.credentials.put(newCredential(TEACHER, teacherHash)));
    expect((await from("9.9.9.9", PASSWORD)).status).toBe(401);
    expect((await from("8.8.8.8", PASSWORD)).status).toBe(200);
  }, 30_000);

  it("salts hashes and rejects short, common and personal passwords", async () => {
    expect(await hashSecret(PASSWORD, "password")).not.toBe(teacherHash);
    expect(teacherHash).toMatch(/^scrypt\$32768\$8\$3\$/);
    expect(await verifySecret(PASSWORD, teacherHash)).toBe(true);
    expect(await verifySecret(PASSWORD, "not a hash")).toBe(false);
    const person = { name: "Dana Whitfield", email: "dwhitfield@school.example" };
    for (const bad of ["short", "elevenchars", "password1234", "Password2026!", "qwertyuiop12", "123456789012", "aaaaaaaaaaaa", "danawhitfield1", "abababababab"]) {
      expect(() => checkPassword(bad, person), bad).toThrow();
    }
    for (const good of [PASSWORD, "Tr4vel-kiwi-93", "blue piano river"]) expect(() => checkPassword(good, person), good).not.toThrow();
  });
});

describe("student PINs", () => {
  const issue = () => as(TEACHER, (db, actor) => issueStudentPin(db, actor, KEIRA));
  const details = async (pin: string) => ({ classCode: "CEDAR6", studentId: (await user(KEIRA)).externalId!, pin });

  it("signs in with class code, student ID and PIN on a browser-session cookie", async () => {
    const { pin } = await issue();
    expect(pin).toMatch(/^\d{6}$/);
    const { status, data, response } = await pinLogin({ ...(await details(pin)), classCode: " cedar-6 " });
    expect(status).toBe(200);
    expect(data.user.id).toBe(KEIRA);
    expect(response.headers.get("set-cookie")).not.toContain("Max-Age");
    expect((await tx((db) => db.authSessions.list({ userId: KEIRA })))[0].method).toBe("student_pin");
  });

  it("gives the same answer for every kind of failure", async () => {
    const right = await details((await issue()).pin);
    const wrongPin = right.pin === "482915" ? "482916" : "482915";
    for (const body of [
      { ...right, pin: wrongPin }, { ...right, pin: "abc" }, { ...right, classCode: "CEDAR7" }, { ...right, classCode: "NOPE" }, { ...right, classCode: "-" },
      { ...right, studentId: "none" }, { ...right, studentId: " " },
    ]) {
      expect(await pinLogin(body), JSON.stringify(body)).toMatchObject({ status: 401, data: { error: REFUSED.pin } });
    }
    expect((await pinLogin(right)).status).toBe(200);
  });

  it("refuses ended enrollments, archived classes and deactivated students", async () => {
    const right = await details((await issue()).pin);
    const [enrollment] = await tx((db) => db.enrollments.list({ studentId: KEIRA, endedAt: null }));
    await tx((db) => db.enrollments.put({ ...enrollment, endedAt: new Date().toISOString() }));
    expect((await pinLogin(right)).status).toBe(401);
    await tx((db) => db.enrollments.put(enrollment));
    await tx(async (db) => db.classes.put({ ...(await db.classes.get("cls-math6"))!, archivedAt: new Date().toISOString() }));
    expect((await pinLogin(right)).status).toBe(401);
    await tx(async (db) => db.classes.put({ ...(await db.classes.get("cls-math6"))!, archivedAt: null }));
    await tx(async (db) => db.users.put({ ...(await db.users.get(KEIRA))!, active: false }));
    expect((await pinLogin(right)).status).toBe(401);
  });

  it("locks after 5 failures and a new PIN clears the lock", async () => {
    const right = await details((await issue()).pin);
    for (let i = 0; i < 5; i++) await pinLogin({ ...right, pin: "x" });
    expect((await pinLogin(right)).status).toBe(401);
    const fresh = await issue();
    expect((await pinLogin({ ...right, pin: fresh.pin })).status).toBe(200);
  });

  it("only lets the school's admins and the class's teachers issue PINs", async () => {
    const student = await signIn(KEIRA);
    await expect(as("usr-teacher-2", (db, a) => issueStudentPin(db, a, KEIRA))).rejects.toMatchObject({ status: 403 });
    await expect(as("usr-curriculum", (db, a) => issueStudentPin(db, a, KEIRA))).rejects.toMatchObject({ status: 403 });
    await expect(as(KEIRA, (db, a) => issueStudentPin(db, a, KEIRA))).rejects.toMatchObject({ status: 403 });
    await expect(as("usr-admin", (db, a) => issueStudentPin(db, a, TEACHER))).rejects.toMatchObject({ status: 404 });
    await expect(as("usr-admin", (db, a) => issueStudentPin(db, { ...a, schoolId: "sch-other" }, KEIRA))).rejects.toMatchObject({ status: 404 });
    await expect(as("usr-teacher-2", (db, a) => issueClassPins(db, a, "cls-math6"))).rejects.toMatchObject({ status: 403 });
    await expect(as("usr-admin", (db, a) => issueClassPins(db, { ...a, schoolId: "sch-other" }, "cls-math6"))).rejects.toMatchObject({ status: 404 });
    expect(await me(student)).toBe(200);
    await as("usr-admin", (db, a) => issueStudentPin(db, a, KEIRA));
    expect(await me(student)).toBe(401);
    expect((await tx((db) => db.audit.list({ action: "account.pin_issued" }))).at(-1)).toMatchObject({ actorId: "usr-admin", targetUserId: KEIRA });
  });

  it("issues a working PIN for every active student in a class", async () => {
    const cards = await as(TEACHER, (db, a) => issueClassPins(db, a, "cls-math6"));
    const enrolled = await tx((db) => db.enrollments.list({ classId: "cls-math6", endedAt: null }));
    expect(cards).toHaveLength(enrolled.length);
    const card = cards[3];
    expect((await pinLogin({ classCode: "CEDAR6", studentId: card.externalId!, pin: card.pin })).data.user.id).toBe(card.studentId);
    const saved = await tx((db) => Promise.all([db.credentials.list(), db.audit.list()]));
    expect(JSON.stringify(saved)).not.toContain(`"${card.pin}"`);
    expect(new Set(Array.from({ length: 200 }, newPin)).size).toBeGreaterThan(190);
  });
});

describe("invite and reset links", () => {
  const admin = "usr-admin";
  const target = "usr-teacher-2";
  const accept = (token: string, purpose: "invite" | "reset", password = NEXT_PASSWORD) =>
    call<Me & { error?: string }>(acceptRoute.POST, { body: { token, purpose, password } });

  it("lets an invited person see who it is for, set a password once and sign in", async () => {
    const { url, expiresAt } = await as(admin, (db, a) => createInvite(db, a, target));
    expect(url).toMatch(/^\/invite#[\w-]{43}$/);
    expect(Date.parse(expiresAt) - Date.now()).toBeGreaterThan(6.9 * 24 * HOUR);
    const token = tokenOf(url);
    expect(JSON.stringify(await tx((db) => db.accountTokens.list()))).not.toContain(token);
    const invited = await user(target);
    expect((await call(linkRoute.POST, { body: { token, purpose: "invite" } })).data).toMatchObject({ name: invited.name, email: invited.email });
    expect((await accept(token, "invite", "password1234")).status).toBe(400);
    const { status, response } = await accept(token, "invite");
    expect(status).toBe(200);
    expect(await me(cookieOf(response))).toBe(200);
    expect((await accept(token, "invite")).status).toBe(404);
    expect((await call(linkRoute.POST, { body: { token, purpose: "invite" } })).status).toBe(404);
    expect((await login(NEXT_PASSWORD, invited.email!)).status).toBe(200);
  });

  it("can be used only once even when two people race", async () => {
    const token = tokenOf((await as(admin, (db, a) => createInvite(db, a, target))).url);
    const statuses = (await Promise.all([accept(token, "invite"), accept(token, "invite", "other maple window")])).map((r) => r.status);
    expect(statuses.sort()).toEqual([200, 404]);
  });

  it("refuses expired, replaced, wrong-purpose and unknown links, and deactivated people", async () => {
    const make = async () => tokenOf((await as(admin, (db, a) => createInvite(db, a, target))).url);
    const replaced = await make();
    const token = await make();
    expect((await accept(replaced, "invite")).status).toBe(404);
    expect((await accept(token, "reset")).status).toBe(404);
    expect((await accept("unknown", "invite")).status).toBe(404);
    await tx(async (db) => db.users.put({ ...(await db.users.get(target))!, active: false }));
    expect((await accept(token, "invite")).status).toBe(404);
    await tx(async (db) => db.users.put({ ...(await db.users.get(target))!, active: true }));
    travel(7 * 24 * HOUR + 1000);
    expect((await accept(token, "invite")).status).toBe(404);
  });

  it("resets a password, ends old sessions and expires after a day", async () => {
    const old = await loginCookie();
    const expired = tokenOf((await as(admin, (db, a) => createReset(db, a, TEACHER))).url);
    travel(24 * HOUR + 1000);
    expect((await accept(expired, "reset")).status).toBe(404);
    vi.useRealTimers();
    const token = tokenOf((await as(admin, (db, a) => createReset(db, a, TEACHER))).url);
    expect(await me(old)).toBe(200);
    expect((await accept(token, "reset")).status).toBe(200);
    expect(await me(old)).toBe(401);
    expect((await login()).status).toBe(401);
    expect((await login(NEXT_PASSWORD)).status).toBe(200);
  });

  it("only lets a school admin make links, for active staff with an email in the same school", async () => {
    for (const actor of [TEACHER, "usr-safety", KEIRA]) {
      await expect(as(actor, (db, a) => createInvite(db, a, target))).rejects.toMatchObject({ status: 403 });
      await expect(as(actor, (db, a) => createReset(db, a, target))).rejects.toMatchObject({ status: 403 });
    }
    await expect(as(admin, (db, a) => createReset(db, { ...a, schoolId: "sch-other" }, target))).rejects.toMatchObject({ status: 404 });
    await expect(as(admin, (db, a) => createInvite(db, a, KEIRA))).rejects.toMatchObject({ status: 409 });
    await expect(as(admin, (db, a) => createInvite(db, a, TEACHER))).rejects.toMatchObject({ status: 409 });
    await tx(async (db) => db.users.put({ ...(await db.users.get(target))!, email: null }));
    await expect(as(admin, (db, a) => createInvite(db, a, target))).rejects.toMatchObject({ status: 409 });
    await tx(async (db) => db.users.put({ ...(await db.users.get(target))!, email: "x@y.example", active: false }));
    await expect(as(admin, (db, a) => createInvite(db, a, target))).rejects.toMatchObject({ status: 409 });
  });

  it("never claims an email was sent when email is not set up", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    const forgot = (address: string) => call<{ emailed: boolean }>(forgotRoute.POST, { body: { email: address } });
    expect((await forgot(email)).data).toEqual({ emailed: false });
    vi.stubEnv("RESEND_API_KEY", "test-key");
    vi.stubEnv("EMAIL_FROM", "Keystone <no-reply@example.org>");
    vi.stubEnv("APP_URL", "");
    expect((await forgot(email)).data).toEqual({ emailed: false });
    expect(await tx((db) => db.accountTokens.list())).toHaveLength(0);
  });

  it("emails a working link once, and answers the same for unknown addresses", async () => {
    vi.stubEnv("RESEND_API_KEY", "test-key");
    vi.stubEnv("EMAIL_FROM", "Keystone <no-reply@example.org>");
    vi.stubEnv("APP_URL", "https://keystone.example.org");
    const sent: { to: string[]; text: string }[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      sent.push(JSON.parse(init.body as string));
      return Response.json({ id: "email-1" });
    });
    const forgot = async (address: string) => {
      const { data } = await call(forgotRoute.POST, { body: { email: address } });
      await Promise.all(pending.splice(0));
      return data;
    };
    expect(await forgot("nobody@example.org")).toEqual({ emailed: true });
    expect(await forgot((await user(admin)).email!)).toEqual({ emailed: true }); // never had a password
    expect(sent).toHaveLength(0);
    expect(await forgot(email)).toEqual({ emailed: true });
    await forgot(email);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toEqual([email]);
    const token = sent[0].text.match(/https:\/\/keystone\.example\.org\/reset-password#([\w-]{43})/)![1];
    expect((await accept(token, "reset")).status).toBe(200);
  });
});

describe("own account", () => {
  const change = (cookie: string, current: string, next: string) => call<{ error?: string }>(changeRoute.POST, { cookie, body: { current, next } });

  it("shows staff their details and students only name and class", async () => {
    const staff = await call<Account>(accountRoute.GET, { cookie: await loginCookie() });
    expect(accountSchema.parse(staff.data)).toMatchObject({ kind: "staff", role: "teacher", email, hasPassword: true });
    const student = await call<Account>(accountRoute.GET, { cookie: await signIn(KEIRA) });
    expect(student.data).toEqual({ kind: "student", name: (await user(KEIRA)).name, classes: ["Math 6 Intervention"] });
    expect((await call(accountRoute.GET)).status).toBe(401);
  });

  it("changes the password and ends the other sessions", async () => {
    const other = await loginCookie();
    const mine = await loginCookie();
    expect((await change(mine, PASSWORD, NEXT_PASSWORD)).status).toBe(200);
    expect([await me(mine), await me(other)]).toEqual([200, 401]);
    expect((await login()).status).toBe(401);
    expect((await login(NEXT_PASSWORD)).status).toBe(200);
  });

  it("refuses wrong, weak and repeated passwords, students, and accounts without one", async () => {
    const cookie = await loginCookie();
    expect((await change(cookie, "wrong password here", NEXT_PASSWORD)).status).toBe(400);
    expect((await change(cookie, PASSWORD, "password1234")).status).toBe(400);
    expect((await change(cookie, PASSWORD, PASSWORD)).status).toBe(400);
    expect((await change("", PASSWORD, NEXT_PASSWORD)).status).toBe(401);
    expect((await change(await signIn(KEIRA), PASSWORD, NEXT_PASSWORD)).status).toBe(403);
    expect((await change(await signIn("usr-admin"), PASSWORD, NEXT_PASSWORD)).status).toBe(409);
    for (let i = 0; i < 4; i++) await change(cookie, "wrong password here", NEXT_PASSWORD);
    expect((await change(cookie, PASSWORD, NEXT_PASSWORD)).status).toBe(409);
  });

  it("signs out everywhere for staff, and only that person", async () => {
    const [first, second, admin] = [await loginCookie(), await loginCookie(), await signIn("usr-admin")];
    expect((await call(everywhereRoute.POST, { cookie: await signIn(KEIRA), body: {} })).status).toBe(403);
    expect((await call(everywhereRoute.POST, { cookie: first, body: {} })).status).toBe(200);
    expect([await me(first), await me(second), await me(admin)]).toEqual([401, 401, 200]);
    await tx((db) => revokeSessions(db, "usr-admin"));
    expect(await me(admin)).toBe(401);
  });
});

describe("requests from other sites", () => {
  const post = (headers: Record<string, string>) =>
    loginRoute.POST(new Request("http://app.example/api/auth/login", { method: "POST", headers, body: JSON.stringify({ email, password: PASSWORD }) }), { params: Promise.resolve({}) });

  it("refuses cross-origin changes and allows our own pages and tools", async () => {
    for (const headers of [
      { "sec-fetch-site": "cross-site" }, { "sec-fetch-site": "same-site" }, { origin: "https://evil.example" }, { origin: "null" }, { origin: "https://app.example" },
      { "sec-fetch-site": "cross-site", origin: "http://app.example" },
    ] as Record<string, string>[]) expect((await post(headers)).status, JSON.stringify(headers)).toBe(403);
    for (const headers of [{}, { "sec-fetch-site": "same-origin" }, { origin: "http://app.example" }, { "x-forwarded-host": "public.example", "x-forwarded-proto": "https", origin: "https://public.example" }] as Record<string, string>[]) {
      expect((await post(headers)).status, JSON.stringify(headers)).toBe(200);
    }
  });

  it("covers every API route, because each one goes through handle()", () => {
    const root = join(process.cwd(), "src/app/api");
    const routes = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((path) => path.endsWith("route.ts"));
    expect(routes.length).toBeGreaterThan(40);
    for (const path of routes) {
      const source = readFileSync(join(root, path), "utf8");
      for (const [, method, value] of source.matchAll(/export (?:const|async function|function) (POST|PUT|PATCH|DELETE)\b\s*=?\s*(\w*)/g)) {
        expect(value, `${path} ${method}`).toBe("handle");
      }
    }
  });
});

describe("page guard", () => {
  it("sends signed-out visitors to sign-in and remembers the page", () => {
    const visit = (url: string, cookie?: string) => proxy(new NextRequest(url, { headers: cookie ? { cookie } : {} })).headers;
    expect(visit("http://localhost/teacher/classes/c1?tab=a").get("location")).toBe("http://localhost/sign-in?next=%2Fteacher%2Fclasses%2Fc1%3Ftab%3Da");
    expect(visit("http://localhost/teacher", "keystone_session=abc").get("location")).toBeNull();
    expect(visit("https://app.example/teacher", "keystone_session=abc").get("location")).toContain("/sign-in");
  });

  it("returns only to our own app pages that fit the role", () => {
    for (const bad of ["https://evil.example", "//evil.example/teacher", "/\\evil.example/teacher", "/\t/evil.example/teacher", "/api/demo/reset", "/teacher/../api/me", "/teachers", "teacher", ["/teacher"], undefined]) {
      expect(safeNext(bad), String(bad)).toBeNull();
    }
    expect(safeNext("/teacher/classes/c1?tab=a")).toBe("/teacher/classes/c1?tab=a");
    expect(destination("teacher", "/teacher/classes/c1")).toBe("/teacher/classes/c1");
    expect(destination("student", "/teacher/classes/c1")).toBe("/learn");
    expect(destination("safety", "/account")).toBe("/account");
    expect(destination("school_admin", null)).toBe("/admin");
  });
});

describe("school setup", () => {
  const input = { school: "Maple Middle", timeZone: "America/Denver", adminName: "Ada Principal", adminEmail: "Ada@Maple.example" };

  it("creates the school and an admin who can accept the invite", async () => {
    const result = await tx((db) => createSchool(db, input));
    expect(await tx((db) => db.schools.get(result.schoolId))).toMatchObject({ name: "Maple Middle", timeZone: "America/Denver" });
    const { status, data } = await call<Me>(acceptRoute.POST, { body: { token: tokenOf(result.url), purpose: "invite", password: PASSWORD } });
    expect(status).toBe(200);
    expect(data).toMatchObject({ schoolName: "Maple Middle", user: { role: "school_admin", email: "ada@maple.example" } });
  });

  it("refuses a bad time zone, a bad email and an email already in use", async () => {
    await expect(tx((db) => createSchool(db, { ...input, timeZone: "Mars/Base" }))).rejects.toMatchObject({ status: 400 });
    await expect(tx((db) => createSchool(db, { ...input, adminEmail: "ada" }))).rejects.toMatchObject({ status: 400 });
    await expect(tx((db) => createSchool(db, { ...input, adminEmail: email.toUpperCase() }))).rejects.toMatchObject({ status: 409 });
  });
});
