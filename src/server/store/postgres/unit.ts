/**
 * One transaction. Statements are sent as soon as they are known and never wait for each other, so a request costs as
 * many round trips as its longest chain of "read, then decide", not as many as it has statements:
 *  - begin, the sign-in lookup, role, school and what nearly every request needs travel together (see signIn)
 *  - `get` and `list` calls made in the same tick become one query per table
 *  - rows already read or written are answered from memory (the snapshot cannot change under us)
 *  - writes are sent without waiting; a rejected one surfaces at the next read or at commit
 */
import { inArray, or, sql, type SQL } from "drizzle-orm";
import type { Role } from "@/domain/enums";
import type { Database, LearnerRecords } from "../repository";
import type { Tables, UserRecord } from "../types";
import type { Connection } from "./driver";
import { ALL_TABLES, SPECS, condition, decode, dialect, select, selectTogether, storable, visible, type TableSpec } from "./tables";

type Name = keyof Tables;
type Row = { id: string } & Record<string, unknown>;
type Where = Record<string, unknown>;

/** Taken at load time so tests that fake timers do not stall queries. */
const defer = setImmediate;

/** Fields worth merging on: calls that differ only in this field become one query. Best first. */
const MERGE_ON = ["studentId", "sessionId", "userId", "classId", "id", "email", "externalId"];
/** Keeps one merged query far below the limit of 65,535 parameters. */
const MERGE_LIMIT = 1000;

interface Deferred { id: string; resolve(row: Row | undefined): void; reject(error: unknown): void }
interface PendingList { key: string; where: Where; mergeOn: string | null; resolve(rows: Row[]): void; reject(error: unknown): void }
interface CachedList { where: Where; promise: Promise<Row[]>; rows: Row[] | null }

interface Cache {
  /** Rows known to exist (or, when null, known not to). */
  rows: Map<string, Row | null>;
  gets: Map<string, Promise<Row | undefined>>;
  lists: Map<string, CachedList>;
  pendingGets: Deferred[];
  pendingLists: PendingList[];
}
/** The column holding the student, for tables read ahead of time. */
const LEARNER_COLUMN = {
  assignments: sql.raw("assignment_learner.student_id"), skillStates: sql.raw("mastery_projection.student_id"), activity: sql.raw("activity_interval.student_id"),
  presence: sql.raw("learner_presence.student_id"), placements: sql.raw("learner_placement.student_id"), streaks: sql.raw("practice_streak.student_id"),
  sessions: sql.raw("learning_session.student_id"), flags: sql.raw("attention_flag.student_id"),
};
const emptyCache = (): Cache => ({ rows: new Map(), gets: new Map(), lists: new Map(), pendingGets: [], pendingLists: [] });

const matches = (row: Row, where: Where) => Object.entries(where).every(([key, value]) => row[key] === value);
const keyFor = (where: Where) => JSON.stringify(Object.entries(where).sort(([a], [b]) => a.localeCompare(b)));

export class Unit {
  statements = 0;
  roundTrips = 0;
  wrote = false;
  /** The first statement the database rejected. Everything after it fails only because of it. */
  failure: { error: unknown } | null = null;

  private school: string | null = null;
  /** True from the moment statements run as keystone_app. */
  private restricted = false;
  private askedWhoIsSignedIn = false;
  private caches = new Map<Name, Cache>();
  private touched = new Set<string>();
  private bumped = new Map<string, number>();
  private flushing = false;
  private last: Promise<void> = Promise.resolve();
  /** One per statement sent, resolved once its answer (or rejection, already noted in `failure`) is in. */
  private answers: Promise<void>[] = [];

  constructor(private connection: Connection, private roles?: readonly Role[]) {}

  /* ---------- sending ---------- */

  /** Sent now, after everything sent before it. A rejection is recorded in `failure`; awaiting the result is optional. */
  send(query: SQL): Promise<unknown[][]> {
    const { sql: text, params } = dialect.sqlToQuery(query);
    const depth = this.roundTrips + 1;
    this.statements++;
    const answered = () => { this.roundTrips = Math.max(this.roundTrips, depth); };
    const result = this.connection.run(text, params).then(
      (rows) => { answered(); return rows; },
      (error) => { answered(); this.failure ??= { error }; throw this.failure.error; },
    );
    this.last = result.then(() => {}, () => {});
    this.answers.push(this.last);
    return result;
  }

  /** Resolves when the last statement sent so far has been answered. */
  settled(): Promise<void> {
    return this.last;
  }

  begin(isolation: "repeatable read" | "serializable") {
    void this.send(sql.raw(`begin isolation level ${isolation}`));
  }

  /**
   * Resolves when the database confirms. A transaction that only read has nothing to wait for.
   * After a rejected write Postgres answers "commit" with ROLLBACK, not with an error, and postgres.js can deliver that
   * answer before the rejection itself. So the outcome of every statement is awaited, and the answer has to be COMMIT.
   */
  async commit(): Promise<void> {
    if (this.failure) throw this.failure.error;
    const before = [...this.answers];
    const done = this.send(sql.raw("commit"));
    // Live views watch a counter on the class. Counting after the commit keeps a whole class of students from
    // queueing for (and clashing on) one row while they answer.
    for (const [id, by] of this.bumped) void this.send(sql`update classroom set roster_version = roster_version + ${by}::integer where id = ${id}`);
    if (!this.wrote) return;
    const [reply] = await Promise.all([done, ...before]);
    if (this.failure) throw (this.failure as { error: unknown }).error;
    const { command } = reply as unknown as { command?: string };
    if (command && command !== "COMMIT") throw new Error(`The transaction was not saved: the database answered ${command}.`);
  }

  rollback() {
    void this.send(sql.raw("rollback"));
  }

  /* ---------- school ---------- */

  scope(schoolId: string) {
    if (this.school === schoolId) return;
    if (!schoolId) throw new Error("scope needs a school id.");
    if (this.school) throw new Error("This transaction already belongs to another school.");
    this.flush();
    this.school = schoolId;
    this.restrict(sql`select set_config('app.school_id', ${schoolId}, true), set_config('app.user_id', '', true), set_config('app.system', 'on', true)`);
    // What was read before may include other schools. People of this one stay known.
    const known = [...(this.caches.get("users")?.rows.values() ?? [])].filter((row) => row?.schoolId === schoolId) as Row[];
    this.caches.clear();
    for (const row of known) this.remember("users", row);
  }

  private restrict(settings: SQL) {
    void this.send(settings);
    void this.send(sql.raw("set local role keystone_app"));
    this.restricted = true;
  }

  /** Statements on sign-in and system tables, which the restricted role cannot reach. */
  private access<T>(name: Name, run: () => T): T {
    if (!this.restricted || SPECS[name].access === "school") return run();
    void this.send(sql.raw("set local role none"));
    const result = run();
    void this.send(sql.raw("set local role keystone_app"));
    return result;
  }

  /* ---------- reading ---------- */

  private cache(name: Name): Cache {
    let cache = this.caches.get(name);
    if (!cache) this.caches.set(name, (cache = emptyCache()));
    return cache;
  }

  private remember(name: Name, row: Row) {
    const cache = this.cache(name);
    if (!cache.rows.has(row.id)) cache.rows.set(row.id, row);
    return cache.rows.get(row.id)!;
  }

  /** Sends at once. Async so that a statement that cannot even be built rejects like one the database refused. */
  private async read(name: Name, where: SQL | undefined): Promise<Row[]> {
    const spec = SPECS[name] as unknown as TableSpec;
    const rows = await this.access(name, () => this.send(select(spec, [visible(spec, { school: this.school }), where])));
    return rows.map((row) => decode<Row>(spec, row));
  }

  private schedule() {
    if (this.flushing) return;
    this.flushing = true;
    defer(() => { this.flushing = false; this.flush(); });
  }

  /** Sends the reads collected so far, for one table or all. */
  private flush(only?: Name) {
    for (const [name, cache] of this.caches) {
      if (only && name !== only) continue;
      const gets = cache.pendingGets.splice(0);
      const lists = cache.pendingLists.splice(0);
      for (let i = 0; i < gets.length; i += MERGE_LIMIT) this.loadRows(name, gets.slice(i, i + MERGE_LIMIT));
      const groups = new Map<string, PendingList[]>();
      for (const pending of lists) {
        const rest = Object.fromEntries(Object.entries(pending.where).filter(([key]) => key !== pending.mergeOn));
        const signature = `${pending.mergeOn}|${keyFor(rest)}`;
        const group = groups.get(signature);
        if (group) group.push(pending);
        else groups.set(signature, [pending]);
      }
      for (const group of groups.values()) for (let i = 0; i < group.length; i += MERGE_LIMIT) this.loadLists(name, group.slice(i, i + MERGE_LIMIT));
    }
  }

  private loadRows(name: Name, wanted: Deferred[]) {
    this.read(name, SPECS[name].ids(wanted.map((w) => w.id))).then(
      (rows) => {
        const found = new Map<string, Row>();
        for (const row of rows) if (!found.has(row.id)) found.set(row.id, row);
        for (const { id, resolve } of wanted) resolve(found.get(id));
      },
      (error) => { for (const { reject } of wanted) reject(error); },
    );
  }

  private loadLists(name: Name, group: PendingList[]) {
    const spec = SPECS[name] as unknown as TableSpec;
    const { where, mergeOn } = group[0];
    const shared = Object.entries(where).filter(([key]) => group.length === 1 || key !== mergeOn).map(([key, value]) => condition(spec, key, value));
    const field = mergeOn && group.length > 1 ? (spec.fields as Record<string, { col: unknown; match?: unknown }>)[mergeOn] : null;
    const values = field ? group.map((pending) => pending.where[mergeOn!]) : [];
    const merged = field && (field.match ? or(...values.map((value) => condition(spec, mergeOn!, value))) : inArray(field.col as SQL, values));
    const all = [...shared, ...(merged ? [merged] : [])];
    this.read(name, all.length ? sql.join(all.map((c) => sql`(${c})`), sql` and `) : undefined).then(
      (rows) => { for (const pending of group) pending.resolve(group.length === 1 ? rows : rows.filter((row) => row[mergeOn!] === pending.where[mergeOn!])); },
      (error) => { for (const { reject } of group) reject(error); },
    );
  }

  /** Never rejects unobserved: callers may start reads they end up not needing. */
  private track<T>(promise: Promise<T>) {
    promise.catch(() => {});
    return promise;
  }

  private fetch(name: Name, id: string): Promise<Row | undefined> {
    const cache = this.cache(name);
    const known = cache.rows.get(id);
    if (known !== undefined) return Promise.resolve(known ?? undefined);
    let pending = cache.gets.get(id);
    if (!pending) {
      pending = this.track(new Promise<Row | undefined>((resolve, reject) => { cache.pendingGets.push({ id, resolve, reject }); }).then((row) => {
        // A write made meanwhile is newer than what was read.
        if (!cache.rows.has(id)) cache.rows.set(id, row ?? null);
        return cache.rows.get(id) ?? undefined;
      }));
      cache.gets.set(id, pending);
      this.schedule();
    }
    return pending;
  }

  private query(name: Name, where: Where): Promise<Row[]> {
    const cache = this.cache(name);
    const key = keyFor(where);
    const cached = cache.lists.get(key);
    if (cached) return cached.rows ? Promise.resolve(cached.rows) : cached.promise;
    // A wider list already asked for holds the answer.
    for (const [, wider] of cache.lists) {
      if (!Object.keys(where).length || !Object.entries(wider.where).every(([k, value]) => k in where && where[k] === value)) continue;
      const rows = wider.rows ? Promise.resolve(wider.rows) : wider.promise;
      return rows.then((all) => all.filter((row) => matches(row, where)));
    }
    const mergeOn = MERGE_ON.find((field) => typeof where[field] === "string") ?? null;
    const entry: CachedList = { where, rows: null, promise: null as never };
    entry.promise = this.track(new Promise<Row[]>((resolve, reject) => { cache.pendingLists.push({ key, where, mergeOn, resolve, reject }); }).then((rows) => {
      entry.rows = rows.map((row) => this.remember(name, row));
      return entry.rows;
    }));
    cache.lists.set(key, entry);
    this.schedule();
    return entry.promise;
  }

  /**
   * The session behind a cookie, the person it belongs to and the rows nearly all their requests start from, in one
   * round trip. The database takes the school from the stored session and limits everything after that lookup to it, so
   * nothing outside the person's school is read even though this process does not know yet who they are.
   */
  private async signIn(id: string): Promise<Row | undefined> {
    if (this.askedWhoIsSignedIn || this.school) return this.fetch("authSessions", id);
    this.askedWhoIsSignedIn = true;
    this.flush();
    const owner = sql`(select user_id from auth_session where id = ${id})`;
    const sessions = this.track(this.read("authSessions", SPECS.authSessions.ids([id])));
    const people = this.track(this.read("users", sql`membership.user_id = ${owner}`));
    this.restrict(sql`select set_config('app.school_id', coalesce(m.school_id, ''), true), set_config('app.signed_in', coalesce(m.user_id, ''), true),
      set_config('app.user_id', '', true), set_config('app.system', 'on', true)
      from (select 1) one left join (select school_id, user_id from membership where user_id = ${owner} order by seq limit 1) m on true`);
    const prefetched = this.prefetch();
    await Promise.all([sessions, people, ...prefetched.map((p) => p.rows)]);

    const [[session], [person]] = await Promise.all([sessions, people]);
    // Anything read before is dropped, as in `scope`.
    this.flush();
    this.caches.clear();
    this.cache("authSessions").rows.set(id, session ?? null);
    if (!session || !person) return session;
    const { schoolId, role } = person as unknown as UserRecord;
    this.school = schoolId;
    this.remember("users", person);
    for (const { audience, rows, keep } of prefetched) if (audience(role)) keep(await rows, person.id);
    return session;
  }

  /** `keep` files the rows under the questions services ask, once it is known whose they are. */
  private prefetch() {
    const me = sql`current_setting('app.signed_in')`;
    const student = (role: Role) => role === "student";
    const staff = (role: Role) => role === "teacher" || role === "school_admin";
    const wanted: { name: Name; audience: (role: Role) => boolean; where: SQL; keep: (rows: Row[], userId: string) => void }[] = [
      { name: "schools", audience: () => true, where: sql`true`, keep: (rows) => rows.forEach((row) => this.remember("schools", row)) },
      { name: "classes", audience: staff, where: sql`true`, keep: (rows) => this.know("classes", { schoolId: this.school }, rows) },
      { name: "classes", audience: student, where: sql`classroom.id in (select classroom_id from enrollment where user_id = ${me} and role = 'student' and ended_at is null)`,
        keep: (rows) => rows.forEach((row) => this.remember("classes", row)) },
      { name: "enrollments", audience: student, where: sql`enrollment.user_id = ${me} and enrollment.ended_at is null`, keep: (rows, studentId) => this.know("enrollments", { studentId, endedAt: null }, rows) },
      { name: "sessions", audience: student, where: sql`learning_session.student_id = ${me} and learning_session.completed_at is null`,
        keep: (rows, studentId) => this.know("sessions", { studentId, closed: false }, rows) },
      { name: "messages", audience: student, where: sql`tutor_message.session_id in (select id from learning_session where student_id = ${me} and completed_at is null)`,
        // Filed per open session, including the ones without messages.
        keep: (rows) => { for (const id of this.cache("sessions").rows.keys()) this.know("messages", { sessionId: id }, rows.filter((row) => row.sessionId === id)); } },
      ...(["assignments", "skillStates", "activity"] as const).map((name) => ({
        name, audience: student, where: sql`${LEARNER_COLUMN[name]} = ${me}`, keep: (rows: Row[], studentId: string) => this.know(name, { studentId }, rows),
      })),
      ...(["presence", "placements", "streaks"] as const).map((name) => ({
        name, audience: student, where: sql`${LEARNER_COLUMN[name]} = ${me}`, keep: (rows: Row[], studentId: string) => void this.cache(name).rows.set(studentId, rows[0] ?? null),
      })),
    ];
    const reads = wanted.filter(({ audience }) => !this.roles || this.roles.some(audience)).map(({ name, audience, where, keep }) => {
      const spec = SPECS[name] as unknown as TableSpec;
      return { audience, keep, spec, where: sql`${spec.schoolColumn} = current_setting('app.school_id') and ${where}` };
    });
    const answer = this.track(this.send(selectTogether(reads)));
    return reads.map(({ audience, keep, spec }, i) => ({
      audience, keep, rows: this.track(answer.then(([lists]) => (lists[i] as unknown[][]).map((row) => decode<Row>(spec, row)))),
    }));
  }

  /** Files rows as the complete answer to a list. */
  private know(name: Name, where: Where, rows: Row[]) {
    const { lists } = this.cache(name);
    const key = keyFor(where);
    if (lists.has(key)) return;
    const kept = rows.map((row) => this.remember(name, row));
    lists.set(key, { where, rows: kept, promise: Promise.resolve(kept) });
  }

  async loadRoster(classIds: string[], records: LearnerRecords[]) {
    if (!this.school || !classIds.length) return;
    this.flush();
    const rooms = sql.join(classIds.map((id) => sql`${id}`), sql`, `);
    const roster = sql`(select user_id from enrollment where school_id = ${this.school} and classroom_id in (${rooms}) and role = 'student' and ended_at is null)`;
    const [enrolled, people, ...found] = await Promise.all([
      this.read("enrollments", sql`enrollment.classroom_id in (${rooms}) and enrollment.ended_at is null`),
      this.read("users", sql`membership.user_id in ${roster}`),
      ...records.map((name) => this.read(name, sql`${LEARNER_COLUMN[name]} in ${roster}${name === "sessions" ? sql` and learning_session.completed_at is null` : sql``}`)),
    ]);
    for (const row of people) this.remember("users", row);
    for (const classId of classIds) this.know("enrollments", { classId, endedAt: null }, enrolled.filter((row) => row.classId === classId));
    const students = new Set(enrolled.map((row) => row.studentId as string));
    records.forEach((name, i) => {
      const single = name === "presence" || name === "placements";
      const byStudent = new Map<string, Row[]>([...students].map((id) => [id, []]));
      for (const row of found[i]) byStudent.get((single ? row.id : row.studentId) as string)?.push(row);
      for (const [studentId, rows] of byStudent) {
        if (!single) this.know(name, name === "sessions" ? { studentId, closed: false } : { studentId }, rows);
        else if (!this.cache(name).rows.has(studentId)) this.cache(name).rows.set(studentId, rows[0] ?? null);
      }
    });
  }

  /* ---------- writing ---------- */

  private write(name: Name, row: Row) {
    const cache = this.cache(name);
    this.flush(name);
    const before = cache.rows.get(row.id) ?? undefined;
    this.store(name, cache, row);
    if (name === "classes" && before && (row.version as number) > (before.version as number) && JSON.stringify({ ...before, version: 0 }) === JSON.stringify({ ...before, ...row, version: 0 })) {
      this.bumped.set(row.id, (this.bumped.get(row.id) ?? 0) + (row.version as number) - (before.version as number));
      return;
    }
    const spec = SPECS[name] as unknown as TableSpec<Row>;
    this.mark(spec, row);
    this.access(name, () => { for (const statement of spec.put(row, { school: this.school }, before)) void this.send(statement); });
  }

  private store(name: Name, cache: Cache, row: Row) {
    cache.rows.set(row.id, row);
    cache.gets.delete(row.id);
    for (const [key, list] of cache.lists) {
      const at = list.rows?.findIndex((r) => r.id === row.id) ?? -1;
      const fits = matches(row, list.where);
      if (list.rows && at >= 0) list.rows = fits ? list.rows.with(at, row) : list.rows.toSpliced(at, 1);
      // Where a row that newly fits belongs in the order is the database's to say.
      else if (!list.rows || fits) cache.lists.delete(key);
    }
  }

  private remove(name: Name, id: string) {
    const cache = this.cache(name);
    this.flush();
    const spec = SPECS[name] as unknown as TableSpec<Row>;
    const before = cache.rows.get(id);
    if (before) this.mark(spec, before);
    this.wrote = true;
    this.access(name, () => { for (const statement of spec.remove(id, { school: this.school })) void this.send(statement); });
    // Removing a person, class or session can take other rows with it.
    if (["users", "classes", "sessions", "assignments"].includes(name)) {
      const people = name === "users" ? null : this.caches.get("users");
      this.caches.clear();
      if (people) this.caches.set("users", people);
    }
    const next = this.cache(name);
    next.rows.set(id, null);
    next.gets.delete(id);
    for (const [key, list] of next.lists) {
      if (!list.rows) next.lists.delete(key);
      else list.rows = list.rows.filter((row) => row.id !== id);
    }
  }

  /**
   * Two transactions that both change one learner's records must not both succeed on the same starting point. They meet
   * on this row: the second to arrive waits for the first, then fails with 40001 and runs again with fresh data.
   */
  private mark(spec: TableSpec<Row>, row: Row) {
    this.wrote = true;
    const student = spec.learner?.(row);
    if (!student || !this.school || this.touched.has(student)) return;
    this.touched.add(student);
    void this.send(sql`insert into learner_revision (school_id, student_id) values (${this.school}, ${student})
      on conflict (school_id, student_id) do update set revision = learner_revision.revision + 1`);
  }

  /* ---------- the interface services see ---------- */

  database(): Database {
    const table = (name: Name) => ({
      get: async (id: string) => {
        this.check();
        const row = await (name === "authSessions" ? this.signIn(id) : this.fetch(name, id));
        return row && structuredClone(row);
      },
      list: async (where: Where = {}) => {
        this.check();
        return structuredClone(await this.query(name, storable(where)));
      },
      put: async (row: Row) => {
        this.check();
        this.write(name, storable(structuredClone(row)));
        return row;
      },
      delete: async (id: string) => {
        this.check();
        this.remove(name, id);
      },
    });
    const tables = Object.fromEntries(ALL_TABLES.map((name) => [name, table(name)]));
    return {
      ...tables, scope: async (schoolId: string) => this.scope(schoolId),
      loadRoster: (classIds: string[], records: LearnerRecords[]) => { this.check(); return this.loadRoster(classIds, records); },
    } as unknown as Database;
  }

  private check() {
    if (this.failure) throw this.failure.error;
  }
}
