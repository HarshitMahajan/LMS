/**
 * Ten classes at work at the same time, through the real route handlers, against the TEST database. In its own school,
 * which is removed afterwards. Never touches the main database.
 *
 *   npx tsx scripts/load-test.ts [--classes 10] [--students 30] [--think 15] [--pool 10] [--keep]
 *
 * `--think` is the average number of seconds a student spends on a question; real students take longer.
 * Everything runs in this one process, so it stands for one server instance plus all its browsers.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { existsSync } from "node:fs";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { parseArgs } from "node:util";
import { sql } from "drizzle-orm";
import * as studentLogin from "@/app/api/auth/student-login/route";
import * as staffLogin from "@/app/api/auth/login/route";
import * as assignRoute from "@/app/api/classes/[id]/assignments/route";
import * as classRoute from "@/app/api/classes/[id]/route";
import * as streamRoute from "@/app/api/classes/[id]/stream/route";
import * as advanceRoute from "@/app/api/sessions/[id]/advance/route";
import * as heartbeatRoute from "@/app/api/sessions/[id]/heartbeat/route";
import * as responsesRoute from "@/app/api/sessions/[id]/responses/route";
import * as sessionRoute from "@/app/api/sessions/[id]/route";
import * as submitRoute from "@/app/api/sessions/[id]/submit/route";
import * as tutorRoute from "@/app/api/sessions/[id]/tutor/route";
import * as todayRoute from "@/app/api/students/me/today/route";
import { connect } from "@/db/client";
import type { AssignResult, ClassDetail, RespondResult, Session, Today } from "@/domain/contracts";
import { getItem } from "@/server/curriculum/release";
import { hashSecret } from "@/server/passwords";
import type { Seed } from "@/server/store/memory";
import { createPostgresRepository, createRunner, type Trace } from "@/server/store/postgres";
import { removeSchool, writeSeed } from "@/server/store/postgres/seeding";
import type { Repository } from "@/server/store/repository";
import { setTutorProvider } from "@/server/tutor/provider";
import { fail } from "./db-connect";

const SCHOOL = "sch-loadtest";
const PIN = "482915";
const PASSWORD = "synthetic load test phrase";
const SKILL = "ratio-describe";

const { values } = parseArgs({ options: {
  classes: { type: "string", default: "10" }, students: { type: "string", default: "30" }, think: { type: "string", default: "15" },
  pool: { type: "string", default: process.env.DATABASE_POOL_MAX ?? "10" }, keep: { type: "boolean", default: false }, test: { type: "boolean" },
} });
const CLASSES = Number(values.classes);
const PER_CLASS = Number(values.students);
const THINK_MS = Number(values.think) * 1000;
const POOL = Number(values.pool);

/* ---------- measuring ---------- */

interface Request { label: string; ms: number; status: number; traces: Trace[] }
const requests: Request[] = [];
const current = new AsyncLocalStorage<Trace[]>();
const failures: string[] = [];

const sleep = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });
const at = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0;
const spread = (numbers: number[]) => {
  const sorted = [...numbers].sort((a, b) => a - b);
  return [at(sorted, 0.5), at(sorted, 0.95), sorted.at(-1) ?? 0].map(Math.round);
};

type Params = Record<string, string>;
type Handler = (req: globalThis.Request, context: { params: Promise<never> }) => Promise<Response>;
interface Options { cookie?: string; params?: Params; body?: unknown; expect?: number[]; address?: string }

async function send(label: string, handler: unknown, { cookie, params = {}, body, expect = [200], address }: Options = {}) {
  const traces: Trace[] = [];
  const started = performance.now();
  const response = await current.run(traces, () => (handler as Handler)(new globalThis.Request("http://localhost/api/load", {
    method: body === undefined ? "GET" : "POST", body: body === undefined ? undefined : JSON.stringify(body),
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}), ...(address ? { "x-forwarded-for": address } : {}) },
  }), { params: Promise.resolve(params as never) }));
  requests.push({ label, ms: performance.now() - started, status: response.status, traces: [...traces] });
  if (!expect.includes(response.status)) {
    failures.push(`${label}: ${response.status} ${(await response.clone().text()).slice(0, 160)}`);
    throw new Error(`${label} answered ${response.status}`);
  }
  return response;
}
const json = async <T>(response: Promise<Response>) => (await response).json() as Promise<T>;
const cookieOf = (response: Response) => response.headers.get("set-cookie")!.split(";")[0];

/* ---------- the school ---------- */

const teacherId = (c: number) => `lt-teacher-${c}`;
const classId = (c: number) => `lt-class-${c}`;
const studentId = (c: number, s: number) => `lt-student-${c}-${s}`;
const codeOf = (c: number) => `LOADT${String.fromCharCode(66 + c)}`;
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

async function buildSchool(): Promise<Seed> {
  const now = new Date().toISOString();
  const [pin, password] = await Promise.all([hashSecret(PIN, "pin"), hashSecret(PASSWORD, "password")]);
  const credential = (id: string, secretHash: string) => ({ id, secretHash, mustChange: false, failedAttempts: 0, lockedUntil: null, updatedAt: now });
  const everyone = range(CLASSES).flatMap((c) => range(PER_CLASS).map((s) => ({ c, s, id: studentId(c, s) })));
  return {
    schools: [{ id: SCHOOL, name: "Synthetic Load School", timeZone: "America/Chicago" }],
    users: [
      ...range(CLASSES).map((c) => ({ id: teacherId(c), schoolId: SCHOOL, name: `Load Teacher ${c}`, role: "teacher" as const, email: `lt-teacher-${c}@load.example`, grade: null, externalId: null, active: true, accommodations: [] })),
      ...everyone.map(({ c, s, id }) => ({ id, schoolId: SCHOOL, name: `Load Student ${c}-${s}`, role: "student" as const, email: null, grade: 6, externalId: `LT${c}X${s}`, active: true, accommodations: [] })),
    ],
    classes: range(CLASSES).map((c) => ({ id: classId(c), schoolId: SCHOOL, name: `Load Class ${c}`, grade: 6, period: "1", teacherIds: [teacherId(c)], version: 1, joinCode: codeOf(c), archivedAt: null })),
    enrollments: everyone.map(({ c, id }) => ({ id: `enr-${id}`, classId: classId(c), studentId: id, startedAt: now, endedAt: null })),
    credentials: [...range(CLASSES).map((c) => credential(teacherId(c), password)), ...everyone.map(({ id }) => credential(id, pin))],
  };
}

/* ---------- people ---------- */

/** Answers saved in each class that no page load has shown yet, by the time they were confirmed to the student. */
const unseen: number[][] = range(CLASSES).map(() => []);
const visibleAfter: number[] = [];

/** The class page: refetches when the stream says so, and every ten seconds. */
async function teacher(c: number, cookie: string, stop: AbortSignal) {
  const params = { id: classId(c) };
  const refresh = async () => {
    const started = performance.now();
    await json<ClassDetail>(send("teacher: class page", classRoute.GET, { cookie, params }));
    const done = performance.now();
    const seen = unseen[c].filter((t) => t <= started);
    unseen[c] = unseen[c].filter((t) => t > started);
    for (const t of seen) visibleAfter.push(done - t);
  };
  const quietly = () => void refresh().catch(() => {});
  const poll = setInterval(quietly, 10_000);
  await refresh();
  const stream = await send("teacher: open stream", streamRoute.GET, { cookie, params });
  const reader = stream.body!.getReader();
  stop.addEventListener("abort", () => void reader.cancel());
  const decoder = new TextDecoder();
  for (let part = await reader.read(); !part.done; part = await reader.read()) if (decoder.decode(part.value).includes("class-changed")) quietly();
  clearInterval(poll);
}

let serial = 0;
const accepted = new Map<string, Set<string>>();

class Student {
  session!: Session;
  constructor(readonly c: number, readonly s: number, readonly cookie: string) {}
  private get params() { return { id: this.session.id }; }

  async open() {
    const today = await json<Today>(send("student: today", todayRoute.GET, { cookie: this.cookie }));
    this.session = await json(send("student: open session", sessionRoute.GET, { cookie: this.cookie, params: { id: today.sessionId! } }));
    await this.advance();
  }
  async advance() {
    this.session = await json(send("student: next step", advanceRoute.POST, { cookie: this.cookie, params: this.params, body: {} }));
  }
  /** One in ten answers is sent twice at once, as an impatient click or a retry on bad wifi would. */
  async answer(itemId: string) {
    const requestId = `load-${++serial}-request`;
    const body = { requestId, itemId, answer: getItem(itemId)!.answer, revision: this.session.revision };
    const once = () => json<RespondResult>(send("student: answer", responsesRoute.POST, { cookie: this.cookie, params: this.params, body }));
    const results = await Promise.all(serial % 10 === 0 ? [once(), once()] : [once()]);
    this.session = results[0].session;
    const mine = accepted.get(this.session.id) ?? new Set();
    accepted.set(this.session.id, mine.add(requestId));
    unseen[this.c].push(performance.now());
  }
  hint() {
    return send("student: hint, provider silent", tutorRoute.POST, { cookie: this.cookie, params: this.params, body: { requestId: `load-${++serial}-hint`, intent: "hint" } });
  }
  beats(stop: AbortSignal) {
    const beat = (body: object) => () => void send("student: heartbeat", heartbeatRoute.POST, { cookie: this.cookie, params: this.params, body }).catch(() => {});
    const timers = [setInterval(beat({}), 20_000)];
    // The two are not in step in a browser either.
    timers.push(setTimeout(() => timers.push(setInterval(beat({ passive: true }), 30_000)), Math.random() * 30_000));
    stop.addEventListener("abort", () => timers.forEach(clearInterval));
  }
  think = () => sleep(THINK_MS * (0.4 + Math.random() * 1.2));

  /** Through practice and up to an answered, unsubmitted check. */
  async work() {
    let asked = this.s % 10 !== 0;
    for (let item = this.session.item; item; item = this.session.item) {
      await this.think();
      if (!asked) {
        asked = true;
        await this.hint();
        this.session = await json(send("student: open session", sessionRoute.GET, { cookie: this.cookie, params: this.params }));
      }
      await this.answer(item.id);
    }
    await this.advance();
    for (const item of this.session.items) {
      await this.think();
      await this.answer(item.id);
    }
  }
  /** One in ten submits is clicked twice. */
  async submit() {
    const once = () => send("student: submit", submitRoute.POST, { cookie: this.cookie, params: this.params, body: {}, expect: [200, 409] });
    const results = await Promise.all((this.c + this.s) % 10 === 0 ? [once(), once()] : [once()]);
    if (!results.some((r) => r.status === 200)) throw new Error("no submit was accepted");
  }
}

/* ---------- the run ---------- */

async function main() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL is not set. The load test never uses another database.");
  for (const main of [process.env.DATABASE_URL, process.env.DATABASE_URL_DIRECT]) {
    if (main && new URL(main).hostname.replace("-pooler", "") === new URL(url).hostname.replace("-pooler", "")) throw new Error("TEST_DATABASE_URL points at the main database. Nothing was done.");
  }

  const connection = connect(url, POOL);
  const admin = connect(url, 1);
  const run = createRunner(admin.db);
  const holder = globalThis as { keystoneRepository?: Repository };
  holder.keystoneRepository = createPostgresRepository(connection.db, { onTrace: (trace) => current.getStore()?.push(trace) });
  // A model that never answers: every hint has to come from the fallback.
  setTutorProvider({ reply: () => new Promise(() => {}) });
  const loop = monitorEventLoopDelay({ resolution: 20 });
  const phase = async <T>(name: string, work: () => Promise<T>) => {
    const started = performance.now();
    const result = await work();
    console.log(`${name}: ${((performance.now() - started) / 1000).toFixed(1)} s`);
    return result;
  };

  try {
    await run((unit) => removeSchool(unit, SCHOOL));
    const seed = await buildSchool();
    await run(async (unit) => writeSeed(unit, seed));
    await Promise.all(range(POOL).map(() => connection.sql`select pg_sleep(0.3)`));
    const pings: number[] = [];
    for (let i = 0; i < 20; i++) {
      const started = performance.now();
      await admin.sql`select 1`;
      pings.push(performance.now() - started);
    }
    const ping = spread(pings)[0];
    console.log(`${CLASSES} classes of ${PER_CLASS}, ${values.think} s per question, ${POOL} connections, ${ping} ms per round trip`);

    const stop = new AbortController();
    loop.enable();
    const teachers = await phase("Teachers sign in and assign a lesson", () => Promise.all(range(CLASSES).map(async (c) => {
      const cookie = cookieOf(await send("teacher: sign in", staffLogin.POST, { body: { email: `lt-teacher-${c}@load.example`, password: PASSWORD }, address: `10.0.${c}.1` }));
      const body = { type: "skill", skillId: SKILL, studentIds: range(PER_CLASS).map((s) => studentId(c, s)), overrideReason: "Load test", idempotencyKey: `load-assign-${c}` };
      const result = await json<AssignResult>(send("teacher: assign to class", assignRoute.POST, { cookie, params: { id: classId(c) }, body }));
      if (result.assigned !== PER_CLASS) throw new Error(`Class ${c}: ${result.assigned} assigned`);
      return cookie;
    })));
    const watching = teachers.map((cookie, c) => teacher(c, cookie, stop.signal).catch((error: Error) => { failures.push(`class page ${c}: ${error.message}`); }));

    // Everyone arrives within the first half minute of the lesson.
    const students = await phase("Students sign in with a PIN and open the lesson", () => Promise.all(range(CLASSES).flatMap((c) => range(PER_CLASS).map(async (s) => {
      await sleep(Math.random() * 30_000);
      const body = { classCode: codeOf(c), studentId: `LT${c}X${s}`, pin: PIN };
      const me = new Student(c, s, cookieOf(await send("student: sign in", studentLogin.POST, { body, address: `10.0.${c}.2` })));
      await me.open();
      me.beats(stop.signal);
      return me;
    }))));
    const lost = await phase("Practice and check, with heartbeats and class pages open", async () => (await Promise.allSettled(students.map((me) => me.work()))).filter((r) => r.status === "rejected"));
    const refused = await phase("Everyone submits at the same moment", async () => (await Promise.allSettled(students.map((me) => me.submit()))).filter((r) => r.status === "rejected"));
    // Time for the last change to reach the class pages.
    await sleep(6000);
    stop.abort();
    await Promise.all(watching);
    loop.disable();

    await Promise.all([verify(run, students), report(ping, loop)]);
    if (lost.length || refused.length) console.log(`${lost.length} students did not finish; ${refused.length} submits failed`);
    if (failures.length) {
      const kinds = new Map<string, number>();
      for (const text of failures) kinds.set(text, (kinds.get(text) ?? 0) + 1);
      console.log(`Errors: ${failures.length}`);
      for (const [text, n] of [...kinds].slice(0, 12)) console.log(`  ${n} x ${text}`);
      process.exitCode = 1;
    } else console.log("Errors: 0");
  } finally {
    if (!values.keep) {
      await sleep(1000);
      await run((unit) => removeSchool(unit, SCHOOL));
      const [left] = await admin.sql`select (select count(*)::int from school where id = ${SCHOOL}) + (select count(*)::int from app_user where id like 'lt-%') + (select count(*)::int from item_response where student_id like 'lt-%') as n`;
      console.log(left.n ? `${left.n} rows were left behind` : "Removed the synthetic school and its records.");
    }
    await Promise.all([connection.sql.end({ timeout: 5 }), admin.sql.end({ timeout: 5 })]);
  }
}

/** Counts what the database holds against what students were told was saved. */
async function verify(run: ReturnType<typeof createRunner>, students: Student[]) {
  const [answers, sessions, submits, mastered, assignments] = await run((unit) => Promise.all([
    unit.send(sql`select session_id, count(*)::int, count(distinct item_key)::int from item_response where school_id = ${SCHOOL} group by 1`),
    unit.send(sql`select student_id, count(*)::int from learning_session where school_id = ${SCHOOL} group by 1`),
    unit.send(sql`select subject_id, count(*)::int from outbox_event where school_id = ${SCHOOL} and type = 'check_submitted' group by 1`),
    unit.send(sql`select count(*)::int from mastery_projection where school_id = ${SCHOOL} and status = 'validated'`),
    unit.send(sql`select count(*)::int from assignment_learner where school_id = ${SCHOOL}`),
  ]));
  const stored = new Map(answers.map(([id, n, items]) => [id as string, { n: n as number, items: items as number }]));
  let promised = 0, missing = 0, extra = 0, repeated = 0;
  for (const me of students) {
    const mine = accepted.get(me.session.id)?.size ?? 0;
    const row = stored.get(me.session.id) ?? { n: 0, items: 0 };
    promised += mine;
    missing += Math.max(0, mine - row.n);
    extra += Math.max(0, row.n - mine);
    repeated += row.n - row.items;
  }
  const people = CLASSES * PER_CLASS;
  console.log(`\nAnswers confirmed to students: ${promised}. Stored: ${[...stored.values()].reduce((n, r) => n + r.n, 0)}. Lost: ${missing}. Extra: ${extra}. Same question twice: ${repeated}.`);
  console.log(`Students with one session: ${sessions.filter(([, n]) => n === 1).length} of ${people}. Checks recorded once: ${submits.filter(([, n]) => n === 1).length}, more than once: ${submits.filter(([, n]) => (n as number) > 1).length}. Skills validated: ${mastered[0][0]}. Assignments: ${assignments[0][0]}.`);
  if (missing || extra || repeated || submits.some(([, n]) => n !== 1) || submits.length !== people || mastered[0][0] !== people) {
    failures.push("the counts do not match");
  }
}

async function report(ping: number, loop: ReturnType<typeof monitorEventLoopDelay>) {
  const rows = [...new Set(requests.map((r) => r.label))].map((label) => {
    const mine = requests.filter((r) => r.label === label);
    const sum = (pick: (t: Trace) => number) => mine.map((r) => r.traces.reduce((n, t) => n + pick(t), 0));
    const [p50, p95, max] = spread(mine.map((r) => r.ms));
    const trips = spread(sum((t) => t.roundTrips));
    const database = spread(sum((t) => Math.max(0, t.ms - t.roundTrips * ping)));
    const waited = spread(sum((t) => t.waited));
    return {
      request: label, count: mine.length, "p50 ms": p50, "p95 ms": p95, "max ms": max, "round trips p50": trips[0], "p95": trips[1],
      "network p50": trips[0] * ping, "database p50": database[0], "database p95": database[1], "waiting p50": waited[0], "waiting p95": waited[1],
      "re-runs": mine.reduce((n, r) => n + r.traces.filter((t) => t.attempt > 1).length, 0), errors: mine.filter((r) => r.status >= 400).length,
    };
  });
  console.log("\nDatabase is the time in a transaction beyond its round trips: running statements, waiting for locks, sending rows. Waiting is for a free connection.");
  console.table(rows);
  const [p50, p95, max] = spread(visibleAfter);
  console.log(`An answer is on the teacher's page after ${p50} ms (p50), ${p95} ms (p95), ${max} ms at most. Target 5000 ms. ${unseen.flat().length} not seen by the end.`);
  console.log(`This process was held up for ${Math.round(loop.percentile(95) / 1e6)} ms (p95), ${Math.round(loop.max / 1e6)} ms at most.`);
}

main().catch(fail).finally(() => setTimeout(() => process.exit(), 500));
