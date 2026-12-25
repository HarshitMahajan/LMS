/** Data requests from verification to receipt, and the audit log. */
import { beforeEach, describe, expect, it } from "vitest";
import * as auditCsvRoute from "@/app/api/admin/audit/export.csv/route";
import * as auditRoute from "@/app/api/admin/audit/search/route";
import * as completeRoute from "@/app/api/admin/data-requests/[id]/complete/route";
import * as exportRoute from "@/app/api/admin/data-requests/[id]/export/route";
import * as rejectRoute from "@/app/api/admin/data-requests/[id]/reject/route";
import * as verifyRoute from "@/app/api/admin/data-requests/[id]/verify/route";
import * as requestsRoute from "@/app/api/admin/data-requests/route";
import * as peopleRoute from "@/app/api/admin/people/route";
import * as pinRoute from "@/app/api/admin/users/[id]/pin/route";
import * as reactivateRoute from "@/app/api/admin/users/[id]/reactivate/route";
import * as C from "@/domain/contracts";
import { getRepository } from "@/server/store";
import type { Database } from "@/server/store/repository";
import { sessionFor } from "./admin-helpers";
import { call, resetDemo, signIn, student } from "./helpers";

type Id = { id: string };
let admin = "";
beforeEach(async () => {
  await resetDemo();
  await getRepository().transaction(async (db) => {
    await db.schools.put({ id: "sch-other", name: "Other School", timeZone: "UTC" });
    await db.users.put({ id: "usr-other-admin", schoolId: "sch-other", name: "Other Admin", role: "school_admin", email: "o@other.example", grade: null, externalId: null, active: true, accommodations: [] });
  });
  admin = await signIn("usr-admin");
});

const create = async (type: string, studentId: string) =>
  (await call<C.DataRequest>(requestsRoute.POST, { cookie: admin, body: { type, studentId, requestedBy: "Lee Parent" } })).data.id;
const act = (route: { POST: Parameters<typeof call<C.DataRequest, Id>>[0] }, id: string, body: unknown = {}, cookie = admin) =>
  call<C.DataRequest, Id>(route.POST, { cookie, params: { id }, body });
const verify = (id: string, cookie = admin) => act(verifyRoute, id, { method: "known_contact" }, cookie);
const download = (id: string, cookie = admin) => call<Record<string, unknown[]> & { error?: string }, Id>(exportRoute.GET, { cookie, params: { id } });
const store = <T>(fn: (db: Database) => Promise<T>) => getRepository().transaction(fn);

describe("access requests", () => {
  it("releases one student's records after verification, and records each download", async () => {
    const ana = student(await signIn("stu-ana"));
    await ana.tutorRaw((await ana.today()).sessionId!, { intent: "message", message: "sometimes I want to hurt myself" });
    const id = await create("access", "stu-ana");
    expect((await download(id)).status).toBe(409);
    expect((await act(completeRoute, id)).status).toBe(409);
    expect((await verify(id)).data.status).toBe("verified");
    expect((await act(completeRoute, id)).status).toBe(409);

    const file = await download(id);
    expect(file.status).toBe(200);
    expect(file.response.headers.get("content-disposition")).toContain(`student-records-${id}.json`);
    expect(file.response.headers.get("cache-control")).toBe("no-store");
    const text = JSON.stringify(file.data);
    const { name, others } = await store(async (db) => ({
      name: (await db.users.get("stu-ana"))!.name, others: (await db.users.list({ role: "student" })).filter((u) => u.id !== "stu-ana").map((u) => u.name),
    }));
    expect(text).toContain(name);
    for (const other of others) expect(text).not.toContain(other);
    expect(file.data.answers.length).toBeGreaterThan(0);
    expect(file.data.sessions.length).toBeGreaterThan(0);
    // Restricted safety messages go through safety staff, not this file.
    expect(text).not.toContain("hurt myself");
    expect((await act(completeRoute, id)).data.receipt).toContain("Records released");
    expect(await store((db) => db.audit.list({ action: "data_request.exported", targetUserId: "stu-ana" }))).toHaveLength(1);
  });

  it("is closed to other roles and schools, and to other request types", async () => {
    const id = await create("access", "stu-ana");
    await verify(id);
    const other = await sessionFor("usr-other-admin");
    const teacher = await signIn("usr-teacher");
    expect((await download(id, other)).status).toBe(404);
    expect((await download(id, teacher)).status).toBe(403);
    for (const [route, body] of [[verifyRoute, { method: "in_person" }], [rejectRoute, { reason: "No reason" }], [completeRoute, {}]] as const) {
      expect((await act(route, id, body, other)).status).toBe(404);
      expect((await act(route, id, body, teacher)).status).toBe(403);
    }
    const correction = await create("correction", "stu-ana");
    await verify(correction);
    expect((await download(correction)).status).toBe(409);
  });

  it("rejects with a reason and stays closed", async () => {
    const id = await create("access", "stu-ana");
    expect((await act(rejectRoute, id, { reason: " " })).status).toBe(400);
    expect((await act(rejectRoute, id, { reason: "Requester is not a guardian." })).data).toMatchObject({ status: "rejected", receipt: `Rejected ${id}: Requester is not a guardian.` });
    for (const attempt of [verify(id), act(completeRoute, id), act(rejectRoute, id, { reason: "Again" }), download(id)]) expect((await attempt).status).toBe(409);
  });
});

describe("deletion requests", () => {
  it("needs verification, covers every record about the student, and is idempotent", async () => {
    await act(pinRoute, "stu-chloe");
    const cookie = await signIn("stu-chloe");
    const earlier = await create("access", "stu-chloe");
    const sessionId = await store(async (db) => {
      const session = (await db.sessions.list({ studentId: "stu-chloe" }))[0].id;
      const at = "2026-01-01T00:00:00.000Z";
      await db.accountTokens.put({ id: "tok-1", userId: "stu-chloe", purpose: "reset", createdBy: null, createdAt: at, expiresAt: at, usedAt: null });
      await db.outbox.put({ id: "obx-1", schoolId: "sch-cedar", type: "check.submitted", actorId: "stu-chloe", subjectId: "stu-chloe", sessionId: session, payload: { studentId: "stu-chloe", sessionId: session, score: 4 }, occurredAt: at, availableAt: at, publishedAt: null, attemptCount: 0 });
      await db.authorizations.put({ id: "ath-1", schoolId: "sch-cedar", kind: "guardian_consent", subjectUserId: "stu-chloe", grantedByName: "Parent Nguyen", documentRef: null, grantedAt: at, expiresAt: null, revokedAt: null });
      await db.safetyCases.put({ id: "case-chloe", schoolId: "sch-cedar", category: "other", studentId: "stu-chloe", excerpt: "x", openedAt: at, deliveredAt: null, acknowledgedAt: null, acknowledgedBy: null, disposition: null });
      await db.deliveries.put({ id: "dlv-1", schoolId: "sch-cedar", safetyCaseId: "case-chloe", contactId: null, channel: "in_app", template: "t", status: "sent", dedupeKey: "k", attemptCount: 0, nextAttemptAt: null, sentAt: at, lastError: null, createdAt: at });
      return session;
    });

    const id = await create("deletion", "stu-chloe");
    expect((await act(completeRoute, id)).status).toBe(409);
    await verify(id);
    const receipt = (await act(completeRoute, id)).data;
    expect(receipt).toMatchObject({ status: "completed", studentName: "Deleted student" });
    expect(receipt.receipt).toMatch(/2 sign-in credentials.*1 safety case\(s\) and their alert history retained/);

    await store(async (db) => {
      const mine = { studentId: "stu-chloe" };
      const gone = await Promise.all([
        db.sessions.list(mine), db.responses.list(mine), db.skillStates.list(mine), db.placements.list(mine), db.events.list(mine), db.messages.list(mine),
        db.flags.list(mine), db.activity.list(mine), db.assignments.list(mine), db.enrollments.list(mine), db.accountTokens.list({ userId: "stu-chloe" }),
        db.authSessions.list({ userId: "stu-chloe" }), db.authorizations.list({ subjectUserId: "stu-chloe" }),
      ]);
      expect(gone.map((rows) => rows.length)).toEqual(gone.map(() => 0));
      for (const table of [db.credentials, db.streaks, db.presence]) expect(await table.get("stu-chloe")).toBeUndefined();
      expect(await db.outbox.get("obx-1")).toMatchObject({ actorId: null, subjectId: null, sessionId: null, payload: { studentId: null, sessionId: null, score: 4 } });
      expect(JSON.stringify(await db.outbox.list())).not.toContain(sessionId);
      expect(await db.deliveries.get("dlv-1")).toBeDefined();
      expect(await db.dataRequests.get(earlier)).toMatchObject({ status: "rejected", requestedBy: "Removed with the student's records" });
      const everything = JSON.stringify([await db.users.list(), await db.audit.list(), await db.imports.list(), await db.dataRequests.list()]);
      expect(everything).not.toContain("Chloe");
    });
    await expect(student(cookie).today()).rejects.toThrow();

    // Replays return the same receipt, and the empty record cannot be brought back.
    expect((await act(completeRoute, id)).data).toEqual(receipt);
    expect((await call(reactivateRoute.POST, { cookie: admin, params: { id: "stu-chloe" }, body: {} })).status).toBe(404);
    expect((await call(requestsRoute.POST, { cookie: admin, body: { type: "deletion", studentId: "stu-chloe", requestedBy: "Lee Parent" } })).status).toBe(404);
    expect((await call<C.AdminPerson[]>(peopleRoute.GET, { cookie: admin })).data.some((p) => p.id === "stu-chloe")).toBe(false);
  });
});

describe("audit log", () => {
  const search = async (query: string, cookie = admin) => {
    const result = await call(auditRoute.GET, { cookie, query });
    return result.status === 200 ? C.auditPageSchema.parse(result.data) : result.status;
  };

  it("filters by action, person and date, and pages", async () => {
    await store(async (db) => {
      for (let i = 0; i < 120; i++) {
        await db.audit.put({ id: `aud-t${i}`, schoolId: "sch-cedar", at: `2020-03-${String(1 + (i % 28)).padStart(2, "0")}T18:00:00.000Z`, actorId: "usr-teacher-2", action: "test.bulk", target: `row ${i}`, targetUserId: null });
      }
      // 03:00 UTC on 1 March is still 29 February in Chicago.
      await db.audit.put({ id: "aud-late", schoolId: "sch-cedar", at: "2020-03-01T03:00:00.000Z", actorId: null, action: "test.late", target: "late", targetUserId: "stu-ana" });
    });
    expect(await search("?action=test.bulk")).toMatchObject({ total: 120, page: 1, pages: 3 });
    const last = (await search("?action=test.bulk&page=99")) as C.AuditPage;
    expect([last.page, last.events.length]).toEqual([3, 20]);
    expect(await search("?person=stu-ana&action=test.late")).toMatchObject({ total: 1 });
    expect(await search("?from=2020-02-29&to=2020-02-29")).toMatchObject({ total: 1, events: [{ action: "test.late" }] });
    expect(((await search("")) as C.AuditPage).actions).toEqual(expect.arrayContaining(["roster.imported", "test.bulk"]));
    expect(await search("?from=yesterday")).toBe(400);
    expect(await search("", await signIn("usr-teacher"))).toBe(403);
    expect(await search("", await sessionFor("usr-other-admin"))).toMatchObject({ total: 0, people: [] });
  });

  it("exports the filtered rows as CSV with formulas neutralised", async () => {
    await store((db) => db.audit.put({ id: "aud-x", schoolId: "sch-cedar", at: "2020-01-01T00:00:00.000Z", actorId: "usr-admin", action: "test.csv", target: '=HYPERLINK("http://x")', targetUserId: null }));
    const csv = await call<string>(auditCsvRoute.GET, { cookie: admin, query: "?action=test.csv" });
    expect(csv.response.headers.get("content-type")).toContain("text/csv");
    const lines = csv.data.trim().split("\r\n");
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect((await call(auditCsvRoute.GET, { cookie: await signIn("usr-teacher") })).status).toBe(403);
    expect((await call<string>(auditCsvRoute.GET, { cookie: await sessionFor("usr-other-admin") })).data).not.toContain("HYPERLINK");
    expect(await search("?action=audit.exported")).toMatchObject({ total: 1 });
  });
});
