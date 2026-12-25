/** Limits on what one person, address or request may use, and where demo mode stops. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import * as previewRoute from "@/app/api/admin/rosters/preview/route";
import * as demoLogin from "@/app/api/auth/demo-login/route";
import * as loginRoute from "@/app/api/auth/login/route";
import * as studentRoute from "@/app/api/auth/student-login/route";
import * as curriculumRoute from "@/app/api/curriculum/route";
import * as resetRoute from "@/app/api/demo/reset/route";
import * as inquiryRoute from "@/app/api/inquiries/route";
import * as meRoute from "@/app/api/me/route";
import * as authoring from "@/domain/authoring";
import * as contracts from "@/domain/contracts";
import { UNKNOWN_ADDRESS, clientAddress } from "@/server/auth";
import { MAX_BODY_BYTES } from "@/server/http";
import { hashSecret } from "@/server/passwords";
import { createSchool, issueStudentPin, newCredential } from "@/server/services/accounts";
import { INQUIRY_LIMIT, resetInquiryLimits } from "@/server/services/public";
import { ADDRESS_LIMIT, UNKNOWN_CODE_LIMIT, resetAddressLimits } from "@/server/services/sign-in";
import { getRepository } from "@/server/store";
import type { Database } from "@/server/store/repository";
import { call, resetDemo, signIn } from "./helpers";

const tx = <T>(fn: (db: Database) => Promise<T>) => getRepository().transaction(async (db) => { await db.scope("sch-cedar"); return fn(db); });
type Route = { POST: (req: Request, context: { params: Promise<Record<string, never>> }) => Promise<Response> };
const post = (route: Route, headers: Record<string, string>, body: unknown) =>
  route.POST(new Request("http://localhost/x", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) }), { params: Promise.resolve({}) });
const from = (route: Route, address: string, body: unknown) => post(route, { "x-forwarded-for": address }, body);
const MINUTE = 60_000;
const travel = (ms: number) => {
  if (!vi.isFakeTimers()) vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(Date.now() + ms);
};
const addRealSchool = () => getRepository().transaction((db) => createSchool(db, { school: "Real School", timeZone: "UTC", adminName: "Rae Real", adminEmail: "rae@real.example" }));

beforeEach(async () => {
  await resetDemo();
  resetAddressLimits();
  resetInquiryLimits();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("client address", () => {
  const read = (header: string | null, hops: string) => {
    vi.stubEnv("TRUSTED_PROXY_HOPS", hops);
    return clientAddress(new Request("http://localhost/x", { headers: header === null ? {} : { "x-forwarded-for": header } }));
  };
  it("is taken only from proxies we run", () => {
    for (const hops of ["", "0", "-1", "1.5", "yes"]) expect(read("9.9.9.9", hops), hops).toBe(UNKNOWN_ADDRESS);
    expect(read("6.6.6.6, 9.9.9.9", "1")).toBe("9.9.9.9");
    expect(read("6.6.6.6, 9.9.9.9, 10.0.0.1", "2")).toBe("9.9.9.9");
    expect(read("9.9.9.9", "2")).toBe(UNKNOWN_ADDRESS);
    expect(read(null, "1")).toBe(UNKNOWN_ADDRESS);
    expect(read("<script>", "1")).toBe(UNKNOWN_ADDRESS);
  });
});

describe("sign-in limits", () => {
  const PASSWORD = "copper lantern orbit";
  const staff = async (password: string) => (await call(loginRoute.POST, { body: { email: "dana.whitfield@cedarridge.example", password } })).status;
  const credential = (id: string) => tx(async (db) => (await db.credentials.get(id))!);
  const studentDetails = (id: string) => tx(async (db) => {
    const { pin } = await issueStudentPin(db, (await db.users.get("usr-admin"))!, id);
    const [enrolled] = await db.enrollments.list({ studentId: id, endedAt: null });
    return { classCode: (await db.classes.get(enrolled.classId))!.joinCode!, studentId: (await db.users.get(id))!.externalId!, pin };
  });

  it("never lock everyone out when the address is not known", async () => {
    const secretHash = await hashSecret(PASSWORD, "password");
    await tx((db) => db.credentials.put(newCredential("usr-teacher", secretHash)));
    await Promise.all(Array.from({ length: ADDRESS_LIMIT.password + 5 }, (_, i) => call(loginRoute.POST, { body: { email: `nobody${i}@x.example`, password: "wrong" } })));
    expect(await staff(PASSWORD)).toBe(200);
  }, 60_000);

  it("count PIN failures by address and class, and made-up codes apart", async () => {
    vi.stubEnv("TRUSTED_PROXY_HOPS", "1");
    const sixth = await studentDetails("stu-sam");
    const other = await tx(async (db) => (await db.classes.list({ schoolId: "sch-cedar" })).find((c) => c.joinCode && c.joinCode !== sixth.classCode)!.joinCode!);
    const tries = (count: number, classCode: string) => Promise.all(Array.from({ length: count }, () => from(studentRoute, "9.9.9.9", { classCode, studentId: "nobody", pin: "000000" })));
    await tries(UNKNOWN_CODE_LIMIT + 1, "NOSUCH");
    await tries(ADDRESS_LIMIT.pin, other);
    expect((await from(studentRoute, "9.9.9.9", sixth)).status).toBe(200);
    // This class has used up its own tries from that address, and only from there.
    await tries(ADDRESS_LIMIT.pin, sixth.classCode);
    expect((await from(studentRoute, "9.9.9.9", sixth)).status).toBe(401);
    expect((await from(studentRoute, "8.8.8.8", sixth)).status).toBe(200);
  }, 60_000);

  it("lock staff for at most 30 minutes and forgive old failures", async () => {
    const secretHash = await hashSecret(PASSWORD, "password");
    await tx((db) => db.credentials.put({ ...newCredential("usr-teacher", secretHash), failedAttempts: 44 }));
    await staff("wrong");
    const { lockedUntil } = await credential("usr-teacher");
    expect(Date.parse(lockedUntil!) - Date.now()).toBeLessThanOrEqual(30 * MINUTE);
    expect(await staff(PASSWORD)).toBe(401);
    travel(31 * MINUTE);
    expect(await staff(PASSWORD)).toBe(200);

    await tx((db) => db.credentials.put({ ...newCredential("usr-teacher", secretHash), failedAttempts: 9, updatedAt: new Date(Date.now() - 125 * MINUTE).toISOString() }));
    await staff("wrong");
    expect(await credential("usr-teacher")).toMatchObject({ failedAttempts: 1, lockedUntil: null });
  });

  it("leave someone guessing a PIN 35 tries in the first day", async () => {
    const details = await studentDetails("stu-sam");
    const wrong = { ...details, pin: details.pin === "000000" ? "111111" : "000000" };
    const end = Date.now() + 24 * 60 * MINUTE;
    let guesses = 0;
    travel(0);
    while (Date.now() < end && guesses < 100) {
      await call(studentRoute.POST, { body: wrong });
      guesses++;
      const { lockedUntil } = await credential("stu-sam");
      if (lockedUntil && Date.parse(lockedUntil) > Date.now()) travel(Date.parse(lockedUntil) - Date.now() + 1000);
    }
    expect(guesses).toBe(35);
  });
});

describe("request size", () => {
  it("is 64 KB, counted in bytes whatever the header claims, and more for a roster", async () => {
    const email = "x".repeat(MAX_BODY_BYTES);
    const refused = await call<{ error: string }>(loginRoute.POST, { body: { email, password: "x" } });
    expect(refused.status).toBe(413);
    expect(refused.data.error).toContain("64 KB");
    expect((await post(loginRoute, { "content-length": "10" }, { email, password: "x" })).status).toBe(413);
    expect((await call(loginRoute.POST, { body: { email: "é".repeat(40_000), password: "x" } })).status).toBe(413);

    const cookie = await signIn("usr-admin");
    const roster = (rows: number) => call(previewRoute.POST, { cookie, body: { classId: "cls-math6", csv: `external_id,name,grade,status\n${"S1,Ari Stone,6,active\n".repeat(rows)}` } });
    expect((await roster(4_000)).status).not.toBe(413);
    expect((await roster(60_000)).status).toBe(413);
  });
});

describe("request schemas", () => {
  /** Paths of strings that have no upper limit. A calendar date always has ten characters. */
  function unlimited(node: unknown, path = ""): string[] {
    if (!node || typeof node !== "object") return [];
    const schema = node as Record<string, unknown>;
    const own = schema.type === "string" && schema.maxLength === undefined && schema.format !== "date" && !schema.enum && schema.const === undefined ? [path] : [];
    return [...own, ...Object.entries(schema).flatMap(([key, value]) => unlimited(value, `${path}/${key}`))];
  }

  it("limit the length of every text they accept", () => {
    const bodies = Object.entries({ ...contracts, ...authoring }).filter(([name]) => name.endsWith("Body") || name === "draftFileSchema") as [string, z.ZodType][];
    expect(bodies.length).toBeGreaterThan(30);
    expect(bodies.flatMap(([name, schema]) => unlimited(z.toJSONSchema(schema, { io: "input", unrepresentable: "any" })).map((path) => name + path))).toEqual([]);
  });
});

describe("inquiries", () => {
  const INQUIRY = { name: "Ada Adult", workEmail: "ada@example.test", role: "other", school: "Any School", state: "OH", grades: "6", students: 10 };

  it("are limited for one address and in total", async () => {
    vi.stubEnv("TRUSTED_PROXY_HOPS", "1");
    const statuses = await Promise.all(Array.from({ length: INQUIRY_LIMIT.address + 1 }, async () => (await from(inquiryRoute, "9.9.9.9", INQUIRY)).status));
    expect(statuses.filter((s) => s === 200)).toHaveLength(INQUIRY_LIMIT.address);
    expect(statuses).toContain(429);
    const rest = await Promise.all(Array.from({ length: INQUIRY_LIMIT.everyone }, async (_, i) => (await from(inquiryRoute, `7.7.7.${i}`, INQUIRY)).status));
    expect(rest.filter((s) => s === 200)).toHaveLength(INQUIRY_LIMIT.everyone - INQUIRY_LIMIT.address);
    travel(61 * MINUTE);
    expect((await from(inquiryRoute, "9.9.9.9", INQUIRY)).status).toBe(200);
  });

  it("have a maximum for each field", async () => {
    for (const field of ["name", "workEmail", "school", "state", "grades", "needs"]) {
      const value = field === "workEmail" ? `${"a".repeat(300)}@example.test` : "x".repeat(1001);
      expect((await call(inquiryRoute.POST, { body: { ...INQUIRY, [field]: value } })).status, field).toBe(400);
    }
  });
});

describe("demo mode", () => {
  const status = async (cookie: string) => (await call(meRoute.GET, { cookie })).status;

  it("works in production while the demo school is alone, and stops beside a real one", async () => {
    const cookie = await signIn("usr-curriculum");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DEMO_MODE", "true");
    expect((await call(demoLogin.POST, { body: { userId: "usr-teacher" } })).status).toBe(200);
    expect(await status(cookie)).toBe(200);
    expect((await call<contracts.Curriculum>(curriculumRoute.GET, { cookie })).data.publishing!.allowed).toBe(true);

    await addRealSchool();
    expect((await call(demoLogin.POST, { body: { userId: "usr-teacher" } })).status).toBe(403);
    expect((await call(resetRoute.POST, { body: {} })).status).toBe(403);
    // Sessions from before stop too, and publishing with them.
    expect(await status(cookie)).toBe(401);
    expect((await call(curriculumRoute.GET, { cookie })).status).toBe(401);
    expect(await getRepository().transaction((db) => db.schools.list())).toHaveLength(2);
  });

  it("keeps working in development beside another school", async () => {
    await addRealSchool();
    expect((await call(demoLogin.POST, { body: { userId: "usr-teacher" } })).status).toBe(200);
  });
});
