/**
 * Against a real, disposable Postgres server, where transactions really run at the same time. Skipped unless
 * TEST_DATABASE_URL is set: npm run db:migrate -- --test && npm run db:seed -- --test && npm run test:neon
 * It resets the demo school in that database.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { connect } from "@/db/client";
import type { Session, Today } from "@/domain/contracts";
import { getItem } from "@/server/curriculum/release";
import { createPostgresRepository, type Trace } from "@/server/store/postgres";
import type { Database, Repository } from "@/server/store/repository";
import { buildSeed } from "@/server/store/seed";
import * as responsesRoute from "@/app/api/sessions/[id]/responses/route";
import { createRunner } from "@/server/store/postgres";
import { removeSchool } from "@/server/store/postgres/seeding";
import { release } from "@/server/curriculum/release";
import { queueSafetyAlerts } from "@/server/services/notify";
import { runTick } from "@/server/worker/tick";
import { call, requestId, signIn, student } from "../server/helpers";
import { measureRequests } from "./support/requests";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("a real Postgres server", () => {
  let connection: ReturnType<typeof connect>;
  let repository: Repository;
  const holder = globalThis as { keystoneRepository?: Repository };
  const traces: Trace[] = [];
  const report: string[] = [];
  const options = { demo: { allowed: () => true, seed: () => buildSeed(new Date()) }, onTrace: (t: Trace) => traces.push(t) };
  const measured = async <T>(label: string, work: () => Promise<T>): Promise<T> => {
    traces.length = 0;
    const started = performance.now();
    const result = await work();
    const sum = (key: "statements" | "roundTrips") => traces.reduce((n, t) => n + t[key], 0);
    report.push(`${label}: ${Math.round(performance.now() - started)} ms, ${traces.length} transaction(s), ${sum("statements")} statements, ${sum("roundTrips")} round trips`);
    return result;
  };
  const inCedar = <T>(fn: (db: Database) => Promise<T>) => repository.transaction(async (db) => { await db.scope("sch-cedar"); return fn(db); });

  beforeAll(async () => {
    connection = connect(url!, 20);
    holder.keystoneRepository = repository = createPostgresRepository(connection.db, options);
    await measured("reset demo school", () => repository.reset());
    // Open the pool, so the timings below are of requests and not of TLS handshakes.
    await Promise.all(Array.from({ length: 20 }, () => connection.sql`select pg_sleep(0.5)`));
  }, 120_000);
  afterAll(async () => {
    holder.keystoneRepository = undefined;
    await connection.sql.end();
    console.info(report.join("\n"));
  });

  it("signs a student in, records placement answers and shows them to a fresh connection", async () => {
    const cookie = await measured("POST demo-login", () => signIn("stu-keira"));
    const api = student(cookie);
    const today: Today = await measured("GET today", () => api.today());
    let session: Session = await measured("GET session", () => api.session(today.sessionId!));
    const answered: string[] = [];
    for (let i = 0; i < 3; i++) {
      const item = session.item!;
      answered.push(item.id);
      session = (await measured(`POST answer ${i + 1}`, () => api.respond(session, item.id, getItem(item.id)!.answer))).session;
    }

    const other = connect(url!, 1);
    try {
      const rows = await other.sql`select item_key, correct from item_response where session_id = ${session.id} order by seq`;
      expect(rows.map((r) => [r.item_key, r.correct])).toEqual(answered.map((id) => [id, true]));
      const [stored] = await other.sql`select position, revision, jsonb_array_length(observations) as seen from learning_session where id = ${session.id}`;
      expect(stored).toMatchObject({ revision: session.revision, seen: 3 });
      const fresh = await createPostgresRepository(other.db).transaction(async (db) => { await db.scope("sch-cedar"); return db.sessions.get(session.id); });
      expect(fresh!.observations).toHaveLength(3);
    } finally {
      await other.sql.end();
    }
  }, 60_000);

  it("applies only one of two answers sent at the same moment", async () => {
    const api = student(await signIn("stu-ivy"));
    const session = await api.session((await api.today()).sessionId!);
    const item = session.item!;
    const before = (await inCedar((db) => db.responses.list({ sessionId: session.id }))).length;
    const key = getItem(item.id)!.answer;
    const results = await measured("two answers at once", () => Promise.all([api.respondRaw(session, item.id, key), api.respondRaw(session, item.id, key)]));
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await inCedar((db) => db.responses.list({ sessionId: session.id }))).toHaveLength(before + 1);
    expect(traces.some((t) => t.attempt > 1), "the second one ran again on fresh data").toBe(true);
  }, 60_000);

  it("records a request once however many times it arrives", async () => {
    const api = student(await signIn("stu-farid"));
    const session = await api.session((await api.today()).sessionId!);
    const item = session.item!;
    const before = (await inCedar((db) => db.responses.list({ sessionId: session.id }))).length;
    const extra = { requestId: requestId() };
    const send = () => api.respondRaw(session, item.id, getItem(item.id)!.answer, extra);
    const results = await Promise.all([send(), send(), send()]);
    const later = await send();
    expect([...results, later].map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect(new Set([...results, later].map((r) => r.data.session.revision)).size).toBe(1);
    expect(await inCedar((db) => db.responses.list({ sessionId: session.id }))).toHaveLength(before + 1);
  }, 60_000);

  it("lets a class answer together without anyone waiting on anyone", async () => {
    const ids = ["stu-chloe", "stu-grace", "stu-kofi", "stu-jonah", "stu-hugo", "stu-ben"];
    const ready = await Promise.all(ids.map(async (id) => {
      const cookie = await signIn(id);
      const api = student(cookie);
      let session = await api.session((await api.today()).sessionId!);
      if (["instruction", "corrective"].includes(session.phase)) session = await api.advance(session.id);
      expect(session.item ?? session.items[0], `${id} is in ${session.phase}`).toBeTruthy();
      return { cookie, session };
    }));
    const results = await measured(`${ids.length} students answering at once`, () => Promise.all(ready.map(({ cookie, session }) => {
      const item = session.item ?? session.items[0];
      return call(responsesRoute.POST, { cookie, params: { id: session.id }, body: { requestId: requestId(), itemId: item.id, answer: getItem(item.id)!.answer, revision: session.revision } });
    })));
    expect(results.map((r) => r.status)).toEqual(ids.map(() => 200));
    expect(traces.every((t) => t.attempt === 1), "nobody had to start again").toBe(true);
  }, 60_000);

  it("answers the requests people wait for within their round trips", async () => {
    const measured = await measureRequests(repository, traces);
    for (const m of measured) report.push(`${m.request}: ${m.ms} ms, ${m.roundTrips} round trips in ${m.transactions} transaction(s)`);
    expect(measured.filter((m) => m.roundTrips > m.limit)).toEqual([]);
  }, 120_000);

  it("sends one alert and opens one follow-up with two workers running at once", async () => {
    const SCHOOL = "sch-two-workers";
    const run = createRunner(connection.db);
    const inSchool = <T>(fn: (db: Database) => Promise<T>) => repository.transaction(async (db) => { await db.scope(SCHOOL); return fn(db); });
    const at = new Date(Date.now() - 60_000).toISOString();
    vi.stubEnv("RESEND_API_KEY", "never-used");
    vi.stubEnv("EMAIL_FROM", "alerts@example.test");
    vi.stubEnv("INQUIRY_EMAIL", "");
    vi.stubGlobal("fetch", () => { throw new Error("Tests must not send email"); });
    const sent: string[] = [];
    const send = async ({ to }: { to: string }) => { sent.push(to); return { id: "accepted" }; };
    try {
      await run((unit) => removeSchool(unit, SCHOOL));
      await repository.transaction((db) => db.schools.put({ id: SCHOOL, name: "Two Workers", timeZone: "UTC" }));
      const students = Array.from({ length: 5 }, (_, i) => `stu-two-workers-${i}`);
      await inSchool(async (db) => {
        await db.classes.put({ id: "cls-two-workers", schoolId: SCHOOL, name: "W", grade: 6, period: "1", teacherIds: [], version: 1, joinCode: null, archivedAt: null });
        await db.safetyContacts.put({ id: "con-two-workers", schoolId: SCHOOL, name: "Contact", email: "two-workers@example.test", priority: 1, active: true, createdAt: at });
        for (const id of students) {
          await db.users.put({ id, schoolId: SCHOOL, name: id, role: "student", email: null, grade: 6, externalId: id, active: true, accommodations: [] });
          await db.enrollments.put({ id: `enr-${id}`, classId: "cls-two-workers", studentId: id, startedAt: at, endedAt: null });
          await db.skillStates.put({ id: `${id}:${release.skills[0].id}`, studentId: id, skillId: release.skills[0].id, status: "validated", validatedAt: at, retentionDueAt: at, retentionClosesAt: null, retainedAt: null, lastScore: "5/5", failedChecks: 0 });
        }
        const opened = await db.safetyCases.put({ id: "case-two-workers", schoolId: SCHOOL, category: "self_harm", studentId: students[0], excerpt: "private words", openedAt: at, deliveredAt: null, acknowledgedAt: null, acknowledgedBy: null, disposition: null });
        await queueSafetyAlerts(db, opened);
      });
      // Later than the moment the alert was queued, so both workers find it due.
      const now = new Date(Date.now() + 1000);
      const both = await measured("two workers, one pass each", () => Promise.all([runTick(repository, now, send), runTick(repository, now, send)]));
      expect(sent.filter((to) => to === "two-workers@example.test")).toHaveLength(1);
      expect(both.map((r) => r.errors)).toEqual([0, 0]);
      report.push(`  re-runs after a clash: ${traces.filter((t) => t.attempt > 1).length}`);
      await runTick(repository, new Date(now.getTime() + 1000), send);

      expect(sent.filter((to) => to === "two-workers@example.test")).toHaveLength(1);
      const [emails, cases, sessions] = await inSchool((db) => Promise.all([db.deliveries.list({ channel: "email" }), db.safetyCases.list(), db.sessions.list()]));
      expect(emails).toMatchObject([{ status: "sent", attemptCount: 1 }]);
      expect(cases[0].deliveredAt).not.toBeNull();
      expect(sessions.map((s) => [s.studentId, s.kind]).sort()).toEqual(students.map((id) => [id, "retention"]));
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      await run((unit) => removeSchool(unit, SCHOOL));
    }
  }, 180_000);
});
