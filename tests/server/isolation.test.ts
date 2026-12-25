/**
 * One school against another, on every route there is. The list of routes comes from the file system: a new route, or a
 * new method on an old one, fails here until someone writes down who may use it and what happens with foreign ids.
 */
import { readdirSync } from "node:fs";
import { join, sep } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { Role } from "@/domain/enums";
import { contentOf } from "@/server/curriculum/compare";
import { release, skillItems } from "@/server/curriculum/release";
import { getRepository } from "@/server/store";
import { sessionFor } from "./admin-helpers";
import { call, resetDemo, signIn } from "./helpers";
import { MARK, oak, openOtherSchool, otherSchoolRecords } from "./other-school";

type Params = Record<string, string>;
type Handler = Parameters<typeof call<unknown, Params>>[0];
interface Try { params?: Params; body?: unknown; query?: string; /** Allowed answers. Refusals unless said otherwise. */ status?: number[]; }
interface Access {
  /** Who may use it. "public" and "signed-in" have no role to check. */
  who: Role[] | "public" | "signed-in";
  /** Requests naming the other school's records, sent by each allowed role of the demo school. */
  foreign?: Try[];
  /** For routes that take no ids: a request whose reply must hold nothing of the other school. */
  own?: Try;
  /** Why neither applies. */
  why?: string;
}

const API = join(process.cwd(), "src", "app", "api");
const ROUTES = readdirSync(API, { recursive: true, encoding: "utf8" }).map((f) => f.split(sep).join("/")).filter((f) => f.endsWith("/route.ts")).map((f) => f.slice(0, -"/route.ts".length)).sort();
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
const modules = import.meta.glob("/src/app/api/**/route.ts") as Record<string, () => Promise<Record<string, Handler | undefined>>>;

const REFUSED = [400, 403, 404, 409];
const ADMIN: Role[] = ["school_admin"];
const TEACHER: Role[] = ["teacher"];
const STAFF: Role[] = ["teacher", "school_admin"];
const STUDENT: Role[] = ["student"];
const AUTHOR: Role[] = ["curriculum"];
const SAFETY: Role[] = ["safety"];

const CLASS = oak("cls-math6");
const PUPIL = oak("stu-ana");
const SESSION = "SESSION";
const SKILL = "unit-rate";
const ITEM = skillItems("ratio-describe", "practice")[0];
const range = "?from=2025-01-01&to=2025-02-01";
const room = { name: "Taken over", grade: 6, period: "", teacherIds: [] as string[] };
const contact = { name: "Any Body", email: "any@school.example" };
const assignment = { type: "skill", skillId: SKILL, studentIds: [PUPIL], idempotencyKey: "isolation-key" };
const draft = { revision: 1 };
const byId = (id: string, body?: unknown): Access["foreign"] => [{ params: { id }, body }];
const adminAct = (id: string, body: unknown = {}): Access => ({ who: ADMIN, foreign: byId(id, body) });
const draftAct = (body: Record<string, unknown> = {}): Access => ({ who: AUTHOR, foreign: [{ body: { ...draft, ...body } }] });
const draftSkill = (body?: unknown): Access => ({ who: AUTHOR, foreign: byId(SKILL, body) });
const publicRoute = (why: string): Access => ({ who: "public", why });

const ACCESS: Record<string, Access> = {
  "GET admin/audit": { who: ADMIN, own: {} },
  "GET admin/audit/export.csv": { who: ADMIN, own: {}, foreign: [{ query: `?person=${PUPIL}`, status: [200, ...REFUSED] }] },
  "GET admin/audit/search": { who: ADMIN, own: {}, foreign: [{ query: `?person=${PUPIL}`, status: [200, ...REFUSED] }] },
  "POST admin/authorizations": { who: ADMIN, foreign: [{ body: { kind: "guardian_consent", subjectUserId: PUPIL, grantedByName: "Pat Rivera", documentRef: "Folder 12", grantedAt: "2025-01-01" } }] },
  "POST admin/authorizations/[id]/revoke": adminAct("oak-authorization"),
  "GET admin/classes": { who: ADMIN, own: {} },
  "POST admin/classes": { who: ADMIN, foreign: [{ body: { ...room, teacherIds: [oak("usr-teacher")] } }] },
  "POST admin/classes/[id]": { who: ADMIN, foreign: [{ params: { id: CLASS }, body: room }, { params: { id: "cls-math6" }, body: { ...room, teacherIds: [oak("usr-teacher")] } }] },
  "POST admin/classes/[id]/archive": adminAct(CLASS),
  "POST admin/classes/[id]/join-code": adminAct(CLASS),
  "POST admin/classes/[id]/pins": { who: STAFF, foreign: byId(CLASS, {}) },
  "GET admin/data-requests": { who: ADMIN, own: {} },
  "POST admin/data-requests": { who: ADMIN, foreign: [{ body: { type: "access", studentId: PUPIL, requestedBy: "A parent" } }] },
  "POST admin/data-requests/[id]/complete": adminAct("oak-request"),
  "GET admin/data-requests/[id]/export": { who: ADMIN, foreign: byId("oak-request") },
  "POST admin/data-requests/[id]/reject": adminAct("oak-request", { reason: "Not ours" }),
  "POST admin/data-requests/[id]/verify": adminAct(oak("dr-seed-ivy"), { method: "in_person" }),
  "GET admin/overview": { who: ADMIN, own: { query: "?days=90" } },
  "GET admin/people": { who: ADMIN, own: {} },
  "POST admin/rosters/commit": { who: ADMIN, foreign: [{ body: { importId: "oak-import" } }] },
  "POST admin/rosters/preview": { who: ADMIN, foreign: [{ body: { classId: CLASS, csv: "external_id,name,grade,status\nN1,Ari Stone,6,active\n" } }] },
  "POST admin/safety-contacts": { who: ADMIN, own: { body: contact } },
  "POST admin/safety-contacts/[id]": adminAct("oak-contact", contact),
  "POST admin/safety-contacts/order": { who: ADMIN, foreign: [{ body: { ids: ["oak-contact"] } }] },
  "GET admin/school": { who: ADMIN, own: {} },
  "POST admin/school": { who: ADMIN, own: { body: { name: "Cedar Ridge Middle School", timeZone: "America/Chicago" } } },
  "GET admin/setup": { who: ADMIN, own: {} },
  "POST admin/staff": { who: ADMIN, foreign: [{ body: { name: "Tess Moore", email: "oak-dana.whitfield@cedarridge.example", role: "teacher" } }] },
  "POST admin/users/[id]/accommodations": adminAct(PUPIL, { accommodations: [] }),
  "POST admin/users/[id]/deactivate": adminAct(PUPIL),
  "POST admin/users/[id]/invite": adminAct(oak("usr-teacher")),
  "POST admin/users/[id]/pin": adminAct(PUPIL),
  "POST admin/users/[id]/reactivate": adminAct(oak("stu-lena")),
  "POST admin/users/[id]/reset": adminAct(oak("usr-teacher")),
  "POST admin/users/[id]/role": adminAct(oak("usr-teacher"), { role: "safety" }),
  "POST admin/users/[id]/transfer": { who: ADMIN, foreign: [{ params: { id: PUPIL }, body: { classId: "cls-math7" } }, { params: { id: "stu-ana" }, body: { classId: CLASS } }] },

  "GET auth/account": { who: "signed-in", own: {} },
  "POST auth/change-password": { who: "signed-in", why: "Changes the caller's own password only." },
  "POST auth/demo-login": { who: "public", foreign: [{ body: { userId: PUPIL }, status: [401] }, { body: { userId: oak("usr-admin") }, status: [401] }] },
  "POST auth/forgot-password": publicRoute("Answers the same for every address; see auth.test.ts."),
  "GET auth/google": publicRoute("Sends the browser to Google."),
  "GET auth/google/callback": publicRoute("Signs in the owner of a verified address; see auth-google.test.ts."),
  "POST auth/link": publicRoute("Needs the token from the link itself."),
  "POST auth/link/accept": publicRoute("Needs the token from the link itself."),
  "POST auth/login": publicRoute("Needs the password; see auth.test.ts."),
  "POST auth/logout": publicRoute("Ends the caller's own session."),
  "POST auth/logout-everywhere": { who: "signed-in", why: "Ends the caller's own sessions only." },
  "POST auth/student-login": publicRoute("Needs the PIN; see auth.test.ts."),

  "GET classes": { who: STAFF, own: {} },
  "GET classes/[id]": { who: STAFF, foreign: byId(CLASS) },
  "GET classes/[id]/assignments": { who: TEACHER, foreign: byId(CLASS) },
  "POST classes/[id]/assignments": { who: TEACHER, foreign: [{ params: { id: CLASS }, body: assignment }, { params: { id: "cls-math6" }, body: assignment }, { params: { id: "cls-math6" }, body: { ...assignment, studentIds: ["stu-ana", PUPIL] } }] },
  "POST classes/[id]/assignments/change": { who: TEACHER, foreign: [
    { params: { id: CLASS }, body: { assignmentIds: ["ASSIGNMENT"], action: "cancel" } }, { params: { id: "cls-math6" }, body: { assignmentIds: ["ASSIGNMENT"], action: "cancel" } },
  ] },
  "GET classes/[id]/groups": { who: STAFF, foreign: byId(CLASS) },
  "GET classes/[id]/report": { who: STAFF, foreign: [{ params: { id: CLASS }, query: range }] },
  "GET classes/[id]/report.csv": { who: STAFF, foreign: [{ params: { id: CLASS }, query: range }, { params: { id: CLASS }, query: `${range}&part=summary` }] },
  "GET classes/[id]/stream": { who: STAFF, foreign: byId(CLASS) },
  "GET classes/[id]/students/[studentId]": { who: STAFF, foreign: [
    { params: { id: CLASS, studentId: PUPIL } }, { params: { id: "cls-math6", studentId: PUPIL } }, { params: { id: "cls-math6", studentId: PUPIL }, query: "?view=summary" },
  ] },
  "GET cron/tick": publicRoute("Needs the cron secret; see ops/routes.test.ts."),

  "GET curriculum": { who: AUTHOR, own: {} },
  "GET curriculum/draft": { who: AUTHOR, own: {} },
  "POST curriculum/draft": { who: AUTHOR, why: "Takes no ids; the draft belongs to the caller's school. See authoring.test.ts." },
  "POST curriculum/draft/details": draftAct({ title: "Taken over", note: "" }),
  "POST curriculum/draft/discard": draftAct(),
  "GET curriculum/draft/export": { who: AUTHOR, foreign: [{ query: "?scope=all" }] },
  "POST curriculum/draft/import": { who: AUTHOR, foreign: [{ body: { ...draft, file: "{}" } }] },
  "POST curriculum/draft/publish": draftAct(),
  "GET curriculum/draft/skills/[id]": draftSkill(),
  "POST curriculum/draft/skills/[id]": draftSkill("CONTENT"),
  "GET curriculum/draft/skills/[id]/preview": draftSkill(),
  "POST curriculum/draft/skills/[id]/review": draftSkill({ ...draft, decision: "approve", comment: "" }),
  "POST curriculum/draft/skills/[id]/submit": draftSkill(draft),
  "POST curriculum/draft/skills/[id]/undo": draftSkill(draft),
  "POST curriculum/draft/update-base": draftAct(),
  "POST curriculum/items/[id]/retire": { who: AUTHOR, why: "Published items are shared by every school. See authoring.test.ts." },
  "GET curriculum/releases": { who: AUTHOR, own: {} },
  "GET curriculum/releases/compare": { who: AUTHOR, foreign: [{ query: "?from=oak-draft&to=oak-draft" }] },
  "GET curriculum/skills/[id]": { who: AUTHOR, own: { params: { id: SKILL } } },

  "POST demo/reset": publicRoute("Demo only, and only ever resets the demo school. Off in production."),
  "GET demo/users": { who: "public", own: {} },
  "POST flags/[id]/acknowledge": { who: TEACHER, foreign: byId("FLAG", {}) },
  "POST flags/[id]/resolve": { who: TEACHER, foreign: byId("FLAG", {}) },
  "GET health": { who: "public", own: {} },
  "POST inquiries": publicRoute("Only writes. Nothing is read back."),
  "GET me": { who: "signed-in", own: {} },
  "GET practice": { who: "public", own: {} },
  "GET practice/[slug]": publicRoute("Published practice without accounts."),
  "POST practice/[slug]/check": publicRoute("Published practice without accounts."),
  "GET safety/cases": { who: SAFETY, own: {} },
  "POST safety/cases/[id]/acknowledge": { who: SAFETY, foreign: byId(oak("case-seed-jonah"), { disposition: "Spoke to the family" }) },
  "GET safety/status": { who: SAFETY, own: {} },
  "GET safety/log": { who: SAFETY, own: {} },
  "GET safety/team": { who: SAFETY, own: {} },
  "POST safety/team": { who: SAFETY, foreign: [{ body: { name: "Taken", email: "oak-dana.whitfield@cedarridge.example" } }] },
  "POST safety/team/[id]/grant": { who: SAFETY, foreign: byId(oak("usr-teacher"), {}) },
  "POST safety/team/[id]/link": { who: SAFETY, foreign: byId(oak("usr-safety"), {}) },
  "GET sessions/[id]": { who: STUDENT, foreign: byId(SESSION) },
  "POST sessions/[id]/advance": { who: STUDENT, foreign: byId(SESSION, {}) },
  "POST sessions/[id]/heartbeat": { who: STUDENT, foreign: byId(SESSION, {}) },
  "POST sessions/[id]/responses": { who: STUDENT, foreign: byId(SESSION, { requestId: "isolation-1", itemId: ITEM.id, answer: ITEM.answer, revision: 1 }) },
  "POST sessions/[id]/submit": { who: STUDENT, foreign: byId(SESSION, {}) },
  "POST sessions/[id]/tutor": { who: STUDENT, foreign: byId(SESSION, { requestId: "isolation-2", intent: "hint" }) },
  "GET students/me/progress": { who: STUDENT, own: {} },
  "GET students/me/today": { who: STUDENT, own: {} },
};

const PEOPLE: Record<Role, string> = { student: "stu-ana", teacher: "usr-teacher", school_admin: "usr-admin", safety: "usr-safety", curriculum: "usr-curriculum" };
const ROLES = Object.keys(PEOPLE) as Role[];
const cookies = {} as Record<Role, string>;
/** Ids the seed makes up, looked up once. */
const found: Record<string, unknown> = {};

const fill = <T>(value: T): T => {
  if (typeof value === "string") return (found[value] ?? value) as T;
  if (Array.isArray(value)) return value.map(fill) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fill(v)])) as T;
  return value;
};
const handler = async (route: string) => {
  const [method, path] = route.split(" ");
  return (await modules[`/src/app/api/${path}/route.ts`]())[method]!;
};
async function send(route: string, attempt: Try, cookie?: string) {
  const { params, query } = fill(attempt);
  const abort = new AbortController();
  const body = fill(attempt.body) ?? (route.startsWith("POST") ? {} : undefined);
  const result = await call<unknown, Params>(await handler(route), { cookie, params, query, body, signal: abort.signal });
  abort.abort();
  return { status: result.status, text: typeof result.data === "string" ? result.data : JSON.stringify(result.data) };
}

beforeAll(async () => {
  await resetDemo();
  await openOtherSchool();
  for (const role of ROLES) cookies[role] = await signIn(PEOPLE[role]);
  const records = await otherSchoolRecords();
  found.SESSION = records.sessions.find((s) => !s.closed && s.phase === "practice")!.id;
  found.ASSIGNMENT = records.assignments.find((a) => a.status === "open")!.id;
  found.FLAG = records.flags.find((f) => f.status === "open" && f.classId === CLASS)!.id;
  found.CONTENT = { ...draft, content: contentOf(release, SKILL) };
});

describe("another school", () => {
  it("has a rule for every route and method in the app", async () => {
    const present: string[] = [];
    for (const path of ROUTES) {
      const route = await modules[`/src/app/api/${path}/route.ts`]();
      for (const method of METHODS) if (route[method]) present.push(`${method} ${path}`);
    }
    expect(present.length).toBeGreaterThan(80);
    expect(Object.keys(ACCESS).sort()).toEqual(present.sort());
    for (const [route, { foreign, own, why }] of Object.entries(ACCESS)) expect(foreign || own || why, route).toBeTruthy();
    // An id in the path is always tried with a foreign id, unless the rule says why not.
    for (const [route, { foreign, why }] of Object.entries(ACCESS)) if (route.includes("[") && route !== "GET curriculum/skills/[id]") expect(foreign || why, route).toBeTruthy();
  });

  it("really holds the records used below, and its own people can read them", async () => {
    const teacher = await sessionFor(oak("usr-teacher"));
    const admin = await sessionFor(oak("usr-admin"));
    const reads: [string, Try, string][] = [
      ["GET classes/[id]", { params: { id: CLASS } }, teacher], ["GET classes/[id]/report", { params: { id: CLASS } }, teacher],
      ["GET classes/[id]/students/[studentId]", { params: { id: CLASS, studentId: PUPIL } }, teacher],
      ["GET admin/people", {}, admin], ["GET admin/data-requests/[id]/export", { params: { id: "oak-request" } }, admin],
      ["GET safety/cases", {}, await sessionFor(oak("usr-safety"))], ["GET curriculum/draft", {}, await sessionFor(oak("usr-curriculum"))],
    ];
    for (const [route, attempt, cookie] of reads) {
      const { status, text } = await send(route, attempt, cookie);
      expect(status, `${route}: ${text.slice(0, 200)}`).toBe(200);
      expect(text, route).toMatch(/oakmark/i);
    }
  });

  it("is refused without a sign-in, and to every role the route is not for", async () => {
    for (const [route, rule] of Object.entries(ACCESS)) {
      if (rule.who === "public") continue;
      const attempt = rule.foreign?.[0] ?? rule.own ?? {
        "POST auth/change-password": { body: { current: "nothing", next: "nothing" } }, "POST curriculum/draft": { body: { title: "Not mine", note: "" } },
        "POST curriculum/items/[id]/retire": { params: { id: ITEM.id }, body: { reason: "Not mine to retire" } },
      }[route] ?? {};
      expect((await send(route, attempt)).status, `${route} without a sign-in`).toBe(401);
      if (rule.who === "signed-in") continue;
      for (const role of ROLES.filter((r) => !rule.who.includes(r))) {
        const { status, text } = await send(route, attempt, cookies[role]);
        expect(status, `${route} as ${role}`).toBe(403);
        expect(text).not.toMatch(MARK);
      }
    }
  });

  it("gives nothing away and cannot be changed, whoever asks", async () => {
    const before = await otherSchoolRecords();
    for (const [route, rule] of Object.entries(ACCESS)) {
      const callers = rule.who === "public" ? [undefined] : (rule.who === "signed-in" ? ROLES : rule.who).map((role) => cookies[role]);
      for (const cookie of callers) {
        for (const attempt of rule.foreign ?? []) {
          const { status, text } = await send(route, attempt, cookie);
          expect(attempt.status ?? REFUSED, `${route} ${JSON.stringify(attempt.params ?? attempt.query ?? "")}: ${text.slice(0, 200)}`).toContain(status);
          expect(text, route).not.toMatch(MARK);
        }
        if (rule.own) {
          const { status, text } = await send(route, rule.own, cookie);
          expect(status, `${route}: ${text.slice(0, 200)}`).toBe(200);
          expect(text, route).not.toMatch(MARK);
        }
      }
    }
    expect(await otherSchoolRecords()).toEqual(before);
    // Nor did any of it leave a record of the demo school pointing at the other one.
    const crossed = await getRepository().transaction(async (db) => {
      await db.scope("sch-cedar");
      return (await Promise.all([db.assignments.list({ classId: "cls-math6" }), db.classes.list({ schoolId: "sch-cedar" }), db.audit.list({ schoolId: "sch-cedar" }), db.dataRequests.list({ schoolId: "sch-cedar" })])).flat();
    });
    expect(crossed.filter((row) => MARK.test(JSON.stringify(row)))).toEqual([]);
  });
});
