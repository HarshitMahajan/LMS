/**
 * How each record in ../types.ts is stored. Most records are one row, described field by field; the ones at the end of
 * the file (users, classes, schools, assignments) span several tables. See "Contract to tables" in docs/DATA_MODEL.md.
 */
import { createHash } from "node:crypto";
import { and, asc, eq, getTableColumns, getTableName, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { PgDialect, QueryBuilder, type PgColumn, type PgTable } from "drizzle-orm/pg-core";
import * as s from "@/db/schema";
import { release } from "../../curriculum/release";
import type { Tables } from "../types";
import { list, upsert, type Value } from "./statements";
import { insertContent, insertRelease, updateRelease } from "./curriculum";
import { FRAMEWORK_NAME, ITEMS_JSON, LABELS_JSON, SKILLS_JSON, readItems, readSkills } from "./curriculum-read";

export const dialect = new PgDialect();
const builder = new QueryBuilder();

interface Field {
  /** What is read back: a column or an expression. */
  col: PgColumn | SQL;
  read?: (value: never) => Value;
  /** How a filter value is compared, when plain equality on `col` is not right. */
  match?: (value: never) => SQL;
  /** Column value(s) written for this field. Fields without `write` are stored by the table's own `put`. */
  write?: (value: never) => Record<string, Value>;
}

export interface Context {
  /** The school of the running transaction, when it has one. */
  school: string | null;
}

export interface TableSpec<T extends { id: string } = { id: string }> {
  fields: { [K in keyof T]-?: Field };
  from: PgTable;
  joins?: { kind: "inner" | "left"; table: PgTable; on: SQL }[];
  /** Rows of `from` that are this record. The rest belong to another one. */
  only?: SQL;
  order: PgColumn;
  /** Condition matching these record ids. May match more; the caller sorts rows by id. */
  ids(ids: string[]): SQL;
  /**
   * school: rows carry school_id and are limited to the transaction's school.
   * secret: sign-in data keyed by user. Read and written with the owner role, limited to the school's members.
   * system: belongs to no school. Owner role.
   */
  access: "school" | "secret" | "system";
  schoolColumn?: PgColumn;
  userColumn?: PgColumn;
  /** Whose records this row belongs to, for the per-learner clash check. */
  learner?: (row: T) => string;
  put(row: T, context: Context, before: T | undefined): SQL[];
  /** Many new rows in one statement, for tables where a record is one row. */
  insert?(rows: T[], context: Context): SQL;
  remove(id: string, context: Context): SQL[];
}

/* ---------- field helpers ---------- */

const keyOf = (table: PgTable, column: PgColumn) => Object.entries(getTableColumns(table)).find(([, c]) => c === column)![0];
const plain = (table: PgTable, col: PgColumn): Field => ({ col, write: (value) => ({ [keyOf(table, col)]: value }) });
const date = (value: string | null) => (value === null ? null : new Date(value));
const time = (table: PgTable, col: PgColumn): Field => ({
  col, read: (value: Date | null) => value && value.toISOString(), match: (value: string) => eq(col, new Date(value)),
  write: (value: string | null) => ({ [keyOf(table, col)]: date(value) }),
});
const custom = (col: PgColumn | SQL, rest: Omit<Field, "col"> = {}): Field => ({ col, ...rest });

/** Postgres text and jsonb cannot hold NUL characters or unpaired surrogates. */
export function storable<T>(value: T): T {
  if (typeof value === "string") return value.replaceAll("\0", "").replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "\uFFFD") as T;
  if (Array.isArray(value)) return value.map(storable) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [storable(k), storable(v)])) as T;
  return value;
}

/* ---------- statements ---------- */

const needSchool = (context: Context, table: PgTable) => {
  if (!context.school) throw new Error(`Call db.scope(schoolId) before writing ${getTableName(table)}.`);
  return context.school;
};

/** A record kept in a single table. */
function single<T extends { id: string }>(
  from: PgTable,
  spec: {
    fields: { [K in keyof T]-?: Field }; order: PgColumn; id?: PgColumn; only?: SQL; access?: TableSpec["access"]; schoolColumn?: PgColumn; userColumn?: PgColumn;
    target?: PgColumn[]; learner?: (row: T) => string;
    /** Columns the record does not carry. */
    extra?: (row: T, context: Context) => Record<string, Value>;
    fixed?: string[]; set?: Record<string, SQL>; appendOnly?: boolean;
  },
): TableSpec<T> {
  const id = spec.id ?? (getTableColumns(from) as Record<string, PgColumn>).id;
  const access = spec.access ?? "school";
  const schoolColumn = access === "school" ? spec.schoolColumn ?? (getTableColumns(from) as Record<string, PgColumn>).schoolId : undefined;
  const carriesSchool = "schoolId" in spec.fields;
  const valuesOf = (row: T, context: Context) => {
    const values: Record<string, Value> = schoolColumn && !carriesSchool ? { schoolId: needSchool(context, from) } : {};
    for (const [key, field] of Object.entries(spec.fields) as [keyof T, Field][]) Object.assign(values, field.write?.(row[key] as never));
    return Object.assign(values, spec.extra?.(row, context));
  };
  return {
    fields: spec.fields, from, only: spec.only, order: spec.order, access, schoolColumn, userColumn: spec.userColumn, learner: spec.learner,
    ids: (ids) => inArray(id, ids),
    insert: (rows, context) => upsert(from, rows.map((row) => valuesOf(row, context))),
    put(row, context) {
      return [upsert(from, [valuesOf(row, context)], spec.appendOnly ? {} : { target: spec.target ?? [id], fixed: ["schoolId", ...(spec.fixed ?? [])], set: spec.set })];
    },
    remove: (value) => [sql`delete from ${from} where ${id} = ${value}`],
  };
}

const ownSchool = (userId: string) => sql`(select school_id from membership where user_id = ${userId} order by seq limit 1)`;

/* ---------- learner records ---------- */

const enrollments = single<Tables["enrollments"]>(s.enrollments, {
  order: s.enrollments.seq, only: eq(s.enrollments.role, "student"), learner: (r) => r.studentId, extra: () => ({ role: "student" }),
  fields: {
    id: plain(s.enrollments, s.enrollments.id), classId: plain(s.enrollments, s.enrollments.classroomId), studentId: plain(s.enrollments, s.enrollments.userId),
    startedAt: time(s.enrollments, s.enrollments.startedAt), endedAt: time(s.enrollments, s.enrollments.endedAt),
  },
});

const L = s.learningSessions;
const sessions = single<Tables["sessions"]>(L, {
  order: L.seq, learner: (r) => r.studentId,
  extra: (r) => ({ skillVersionId: r.skillId && `${r.releaseId}:${r.skillId}`, completedAt: r.closed ? new Date(r.updatedAt) : null }),
  // The first closing time stays when a closed session is written again.
  set: { completedAt: sql`case when excluded.completed_at is not null then coalesce(${L}.completed_at, excluded.completed_at) end` },
  fields: {
    id: plain(L, L.id), studentId: plain(L, L.studentId), classId: plain(L, L.classroomId), assignmentId: plain(L, L.assignmentId), kind: plain(L, L.kind),
    phase: plain(L, L.phase), skillId: plain(L, L.skillKey), goalSkillId: plain(L, L.goalSkillKey), routeReason: plain(L, L.pathReason),
    queuedPrerequisite: plain(L, L.queuedPrerequisite), itemIds: plain(L, L.itemKeys), form: plain(L, L.form), index: plain(L, L.position), tries: plain(L, L.itemTries),
    practiceTotal: plain(L, L.practiceTotal), answers: plain(L, L.answers), unsure: plain(L, L.unsure), observations: plain(L, L.observations), total: plain(L, L.total),
    revision: plain(L, L.revision), requests: plain(L, L.requests), hintsServed: plain(L, L.hintsServed), result: plain(L, L.result),
    closed: custom(sql`${L.completedAt} is not null`, { match: (closed: boolean) => (closed ? sql`${L.completedAt} is not null` : isNull(L.completedAt)) }),
    nextSessionId: plain(L, L.nextSessionId), releaseId: plain(L, L.releaseId), policyVersion: plain(L, L.policyVersion), accommodations: plain(L, L.accommodations),
    createdAt: time(L, L.createdAt), updatedAt: time(L, L.updatedAt),
  },
});

const R = s.itemResponses;
const responses = single<Tables["responses"]>(R, {
  order: R.seq, learner: (r) => r.studentId,
  fields: {
    id: plain(R, R.id), sessionId: plain(R, R.sessionId), studentId: plain(R, R.studentId), classId: plain(R, R.classroomId), skillId: plain(R, R.skillKey),
    itemId: plain(R, R.itemKey), family: plain(R, R.familyKey), phase: plain(R, R.phase), answer: plain(R, R.answer), correct: plain(R, R.correct),
    unsure: plain(R, R.unsure), misconception: plain(R, R.misconceptionCode), at: time(R, R.createdAt),
  },
});

const M = s.masteryProjections;
const stateIs = (id: string) => {
  const cut = id.lastIndexOf(":");
  return and(eq(M.studentId, id.slice(0, cut)), eq(M.skillKey, id.slice(cut + 1)))!;
};
const skillStates: TableSpec<Tables["skillStates"]> = {
  ...single<Tables["skillStates"]>(M, {
    order: M.seq, id: M.studentId, target: [M.schoolId, M.studentId, M.skillKey], learner: (r) => r.studentId,
    extra: () => ({ updatedAt: new Date() }),
    fields: {
      id: custom(sql`${M.studentId} || ':' || ${M.skillKey}`, { match: stateIs }),
      studentId: plain(M, M.studentId), skillId: plain(M, M.skillKey), status: plain(M, M.status), validatedAt: time(M, M.validatedAt),
      retentionDueAt: time(M, M.retentionDueAt), retentionClosesAt: time(M, M.retentionClosesAt), retainedAt: time(M, M.retainedAt),
      lastScore: custom(sql`${M.lastScore} || '/' || ${M.lastTotal}`, {
        write: (score: string | null) => {
          const parts = score === null ? null : /^(\d+)\/(\d+)$/.exec(score);
          if (score !== null && !parts) throw new Error("lastScore must look like 4/5.");
          return { lastScore: parts && Number(parts[1]), lastTotal: parts && Number(parts[2]) };
        },
      }),
      failedChecks: plain(M, M.failedCheckCount),
    },
  }),
  ids: (ids) => or(...ids.map(stateIs))!,
  remove: (id) => [sql`delete from ${M} where ${stateIs(id)}`],
};

const P = s.learnerPlacements;
const placements = single<Tables["placements"]>(P, {
  order: P.seq, id: P.studentId, target: [P.schoolId, P.studentId], learner: (r) => r.studentId,
  fields: { id: custom(P.studentId), studentId: plain(P, P.studentId), at: time(P, P.at), observations: plain(P, P.observations), estimates: plain(P, P.estimates) },
});

const E = s.learningEvents;
const events = single<Tables["events"]>(E, {
  order: E.seq, learner: (r) => r.studentId,
  fields: {
    id: plain(E, E.id), studentId: plain(E, E.studentId), classId: plain(E, E.classroomId), at: time(E, E.at), type: plain(E, E.type), label: plain(E, E.label), detail: plain(E, E.detail),
  },
});

const T = s.tutorMessages;
const messages = single<Tables["messages"]>(T, {
  order: T.seq, learner: (r) => r.studentId,
  fields: {
    id: plain(T, T.id), sessionId: plain(T, T.sessionId), studentId: plain(T, T.studentId), itemId: plain(T, T.itemKey), role: plain(T, T.role), text: plain(T, T.text),
    at: time(T, T.createdAt), source: plain(T, T.source), restricted: plain(T, T.restricted), requestId: plain(T, T.requestId),
  },
});

const F = s.attentionFlags;
const flags = single<Tables["flags"]>(F, {
  order: F.seq, learner: (r) => r.studentId,
  fields: {
    id: plain(F, F.id), studentId: plain(F, F.studentId), classId: plain(F, F.classroomId), assignmentId: plain(F, F.assignmentId), type: plain(F, F.type),
    status: plain(F, F.status), title: plain(F, F.title), reason: plain(F, F.reason), openedAt: time(F, F.openedAt), lastSignalAt: time(F, F.lastSignalAt),
    skillId: plain(F, F.skillKey), note: plain(F, F.note), resolvedAt: time(F, F.resolvedAt),
  },
});

const K = s.practiceStreaks;
const streaks = single<Tables["streaks"]>(K, {
  order: K.seq, id: K.studentId, target: [K.schoolId, K.studentId], learner: (r) => r.id, extra: () => ({ updatedAt: new Date() }),
  fields: { id: plain(K, K.studentId), count: plain(K, K.count), requestIds: plain(K, K.requestIds) },
});

/** Presence and activity are written together on every ping. The presence row itself is the clash check for both. */
const N = s.learnerPresence;
const presence = single<Tables["presence"]>(N, {
  order: N.seq, id: N.studentId, target: [N.schoolId, N.studentId],
  fields: {
    id: plain(N, N.studentId), lastSeenAt: time(N, N.lastSeenAt), lastActivityAt: time(N, N.lastActivityAt), pings: plain(N, N.pings), simulated: plain(N, N.simulated),
  },
});

const A = s.activityIntervals;
const activity = single<Tables["activity"]>(A, {
  order: A.seq,
  fields: { id: plain(A, A.id), studentId: plain(A, A.studentId), classId: plain(A, A.classroomId), startAt: time(A, A.startedAt), endAt: time(A, A.endedAt) },
});

/* ---------- operations ---------- */

const C = s.safetyCases;
const safetyCases = single<Tables["safetyCases"]>(C, {
  order: C.seq,
  fields: {
    id: plain(C, C.id), schoolId: plain(C, C.schoolId), category: plain(C, C.category), studentId: plain(C, C.studentId), excerpt: plain(C, C.excerpt),
    openedAt: time(C, C.openedAt), deliveredAt: time(C, C.deliveredAt), acknowledgedAt: time(C, C.acknowledgedAt), acknowledgedBy: plain(C, C.acknowledgedBy), disposition: plain(C, C.disposition),
  },
});

const D = s.dataRequests;
const dataRequests = single<Tables["dataRequests"]>(D, {
  order: D.seq,
  fields: {
    id: plain(D, D.id), schoolId: plain(D, D.schoolId), type: plain(D, D.type), status: plain(D, D.status), studentId: plain(D, D.studentId), requestedBy: plain(D, D.requestedBy),
    createdAt: time(D, D.createdAt), completedAt: time(D, D.completedAt), receipt: plain(D, D.receipt),
  },
});

const U = s.auditEvents;
const SYSTEM = "system";
const audit = single<Tables["audit"]>(U, {
  order: U.seq, appendOnly: true,
  extra: (r) => ({
    actorRole: r.actorId ? sql`coalesce((select role from membership where school_id = ${r.schoolId} and user_id = ${r.actorId}), ${SYSTEM})` : SYSTEM,
    targetType: r.targetUserId ? "user" : r.action.split(".")[0], targetId: r.targetUserId ?? r.id,
  }),
  fields: {
    id: plain(U, U.id), schoolId: plain(U, U.schoolId), at: time(U, U.at), action: plain(U, U.action), targetUserId: plain(U, U.targetUserId), target: plain(U, U.summary),
    actorId: custom(sql`nullif(${U.actorId}, 'system')`, { write: (id: string | null) => ({ actorId: id ?? SYSTEM }) }),
  },
});

const I = s.idempotencyKeys;
const idempotency = single<Tables["idempotency"]>(I, {
  order: I.seq, fields: { id: plain(I, I.id), hash: plain(I, I.payloadHash), assignmentId: plain(I, I.assignmentId), assigned: plain(I, I.assigned) },
});

const O = s.rosterImports;
const imports = single<Tables["imports"]>(O, {
  order: O.seq, fixed: ["rosterVersion", "sourceHash"],
  extra: (r) => ({
    status: r.committed ? "committed" : "previewed", committedAt: r.committed ? new Date() : null, sourceHash: createHash("sha256").update(r.csv).digest("hex"),
    rosterVersion: sql`coalesce((select roster_version from classroom where id = ${r.classId}), 0)`,
  }),
  set: { committedAt: sql`case when excluded.committed_at is not null then coalesce(${O}.committed_at, excluded.committed_at) end` },
  fields: {
    id: plain(O, O.id), schoolId: plain(O, O.schoolId), classId: plain(O, O.classroomId), createdAt: time(O, O.createdAt), csv: plain(O, O.csv), preview: plain(O, O.preview), committed: plain(O, O.result),
    createdBy: custom(O.uploadedBy, { read: (id: string | null) => id ?? "", write: (id: string) => ({ uploadedBy: id || null }) }),
  },
});

const G = s.safetyContacts;
const safetyContacts = single<Tables["safetyContacts"]>(G, {
  order: G.seq,
  fields: {
    id: plain(G, G.id), schoolId: plain(G, G.schoolId), name: plain(G, G.name), email: plain(G, G.email), priority: plain(G, G.priority), active: plain(G, G.active), createdAt: time(G, G.createdAt),
  },
});

const V = s.notificationDeliveries;
const deliveries = single<Tables["deliveries"]>(V, {
  order: V.seq, extra: () => ({ updatedAt: new Date() }),
  fields: {
    id: plain(V, V.id), schoolId: plain(V, V.schoolId), safetyCaseId: plain(V, V.safetyCaseId), contactId: plain(V, V.contactId), channel: plain(V, V.channel), template: plain(V, V.template),
    status: plain(V, V.status), dedupeKey: plain(V, V.dedupeKey), attemptCount: plain(V, V.attemptCount), nextAttemptAt: time(V, V.nextAttemptAt), sentAt: time(V, V.sentAt),
    lastError: plain(V, V.lastError), createdAt: time(V, V.createdAt),
  },
});

const B = s.outboxEvents;
const outbox = single<Tables["outbox"]>(B, {
  order: B.seq,
  fields: {
    id: plain(B, B.id), schoolId: plain(B, B.schoolId), type: plain(B, B.type), actorId: plain(B, B.actorId), subjectId: plain(B, B.subjectId), sessionId: plain(B, B.sessionId),
    payload: plain(B, B.payload), occurredAt: time(B, B.occurredAt), availableAt: time(B, B.availableAt), publishedAt: time(B, B.publishedAt), attemptCount: plain(B, B.attemptCount),
  },
});

const Z = s.accessAuthorizations;
const authorizations = single<Tables["authorizations"]>(Z, {
  order: Z.seq,
  fields: {
    id: plain(Z, Z.id), schoolId: plain(Z, Z.schoolId), kind: plain(Z, Z.kind), subjectUserId: plain(Z, Z.subjectUserId), grantedByName: plain(Z, Z.grantedByName),
    documentRef: plain(Z, Z.documentRef), grantedAt: time(Z, Z.grantedAt), expiresAt: time(Z, Z.expiresAt), revokedAt: time(Z, Z.revokedAt),
  },
});

/* ---------- sign-in and system (owner role) ---------- */

const H = s.authSessions;
const authSessions = single<Tables["authSessions"]>(H, {
  order: H.seq, access: "secret", userColumn: H.userId, extra: (r) => ({ tokenHash: r.id, schoolId: ownSchool(r.userId) }),
  fields: { id: plain(H, H.id), userId: plain(H, H.userId), method: plain(H, H.method), createdAt: time(H, H.createdAt), expiresAt: time(H, H.expiresAt) },
});

const Q = s.credentials;
const credentials = single<Tables["credentials"]>(Q, {
  order: Q.seq, access: "secret", id: Q.userId, userColumn: Q.userId,
  fields: {
    id: plain(Q, Q.userId), secretHash: plain(Q, Q.secretHash), mustChange: plain(Q, Q.mustChange), failedAttempts: plain(Q, Q.failedAttempts),
    lockedUntil: time(Q, Q.lockedUntil), updatedAt: time(Q, Q.updatedAt),
  },
});

const J = s.accountTokens;
const accountTokens = single<Tables["accountTokens"]>(J, {
  order: J.seq, access: "secret", userColumn: J.userId,
  fields: {
    id: plain(J, J.id), userId: plain(J, J.userId), purpose: plain(J, J.purpose), createdBy: plain(J, J.createdBy), createdAt: time(J, J.createdAt),
    expiresAt: time(J, J.expiresAt), usedAt: time(J, J.usedAt),
  },
});

const Y = s.inquiries;
const INQUIRY_COLUMNS = ["name", "workEmail", "role", "school", "state", "grades", "students", "needs"];
const inquiries = single<Tables["inquiries"]>(Y, {
  order: Y.seq, access: "system", extra: (r) => ({ reference: r.id }),
  fields: {
    id: plain(Y, Y.id), at: time(Y, Y.createdAt), handedOffAt: time(Y, Y.handedOffAt),
    body: custom(sql`${Y.extra} || jsonb_strip_nulls(jsonb_build_object('name', ${Y.name}, 'workEmail', ${Y.workEmail}, 'role', ${Y.role}, 'school', ${Y.school},
      'state', ${Y.state}, 'grades', ${Y.grades}, 'students', ${Y.students}, 'needs', ${Y.needs}))`, {
      write: (body: Record<string, unknown>) => ({
        ...Object.fromEntries(INQUIRY_COLUMNS.map((key) => [key, body[key] ?? null])),
        extra: Object.fromEntries(Object.entries(body).filter(([key]) => !INQUIRY_COLUMNS.includes(key))),
      }),
    }),
  },
});

const W = s.workerStates;
const workerState = single<Tables["workerState"]>(W, { order: W.seq, access: "system", fields: { id: plain(W, W.id), lastTickAt: time(W, W.lastTickAt) } });

/* ---------- records spread over several tables ---------- */

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const X = s.schools;
const schools: TableSpec<Tables["schools"]> = {
  ...single<Tables["schools"]>(X, { order: X.seq, schoolColumn: X.id, fields: { id: plain(X, X.id), name: plain(X, X.name), timeZone: plain(X, X.timeZone) } }),
  insert: undefined,
  put(row, context) {
    if (context.school) return [sql`update ${X} set name = ${row.name}, time_zone = ${row.timeZone}, updated_at = now() where ${X.id} = ${row.id}`];
    // A school created outside any district gets an organization of its own.
    const organizationId = `org-${row.id}`;
    return [
      upsert(s.organizations, [{ id: organizationId, name: row.name }], { skip: true }),
      upsert(X, [{ id: row.id, organizationId, name: row.name, timeZone: row.timeZone }], { target: [X.id], fixed: ["organizationId"] }),
    ];
  },
};

const CR = s.classrooms;
const activeTeacher = sql`ended_at is null and role = 'teacher'`;
const classes: TableSpec<Tables["classes"]> = {
  ...single<Tables["classes"]>(CR, {
    order: CR.seq,
    fields: {
      id: plain(CR, CR.id), schoolId: plain(CR, CR.schoolId), name: plain(CR, CR.name), grade: plain(CR, CR.grade), period: plain(CR, CR.period),
      teacherIds: custom(sql`coalesce((select jsonb_agg(e.user_id order by e.position, e.seq) from enrollment e
        where e.classroom_id = "classroom"."id" and e.role = 'teacher' and e.ended_at is null), '[]'::jsonb)`),
      version: plain(CR, CR.rosterVersion), joinCode: plain(CR, CR.joinCode), archivedAt: time(CR, CR.archivedAt),
    },
  }),
  insert: undefined,
  put(row, _context, before) {
    const values = {
      id: row.id, schoolId: row.schoolId, name: row.name, grade: row.grade, period: row.period, rosterVersion: row.version, joinCode: row.joinCode, archivedAt: date(row.archivedAt), updatedAt: new Date(),
    };
    const out = [upsert(CR, [values], { target: [CR.id], fixed: ["schoolId"], set: { rosterVersion: sql`greatest(${CR}.roster_version, excluded.roster_version)` } })];
    if (before && same(before.teacherIds, row.teacherIds)) return out;
    const teachers = [...new Set(row.teacherIds)];
    const staying = teachers.length ? sql` and user_id not in (${list(teachers.map((id) => sql`${id}`))})` : sql``;
    out.push(sql`update enrollment set ended_at = greatest(now(), started_at) where classroom_id = ${row.id} and ${activeTeacher}${staying}`);
    if (teachers.length) {
      out.push(upsert(s.enrollments, teachers.map((userId, position) => ({ schoolId: row.schoolId, classroomId: row.id, userId, role: "teacher", position })), {
        target: [s.enrollments.classroomId, s.enrollments.userId], where: sql`ended_at is null`, fixed: ["schoolId", "role"],
      }));
    }
    return out;
  },
};

const MB = s.memberships;
const AU = s.users;
const XI = s.externalIdentities;
const AC = s.accommodations;
const users: TableSpec<Tables["users"]> = {
  from: MB, order: MB.seq, access: "school", schoolColumn: MB.schoolId,
  joins: [
    { kind: "inner", table: AU, on: eq(AU.id, MB.userId) },
    { kind: "left", table: XI, on: and(eq(XI.schoolId, MB.schoolId), eq(XI.userId, MB.userId), eq(XI.provider, "csv"))! },
  ],
  fields: {
    id: custom(MB.userId), schoolId: custom(MB.schoolId), name: custom(AU.name), role: custom(MB.role), grade: custom(AU.grade), externalId: custom(XI.externalId),
    // The index is on lower(email); the exact comparison keeps this an equality filter.
    email: custom(AU.email, { match: (email: string) => and(sql`lower(${AU.email}) = lower(${email})`, eq(AU.email, email))! }),
    active: custom(sql`${MB.status} = 'active'`, { match: (active: boolean) => eq(MB.status, active ? "active" : "inactive") }),
    accommodations: custom(sql`coalesce((select jsonb_agg(a.label order by a.position, a.code) from accommodation a
      where a.school_id = ${MB.schoolId} and a.student_id = ${MB.userId} and a.ended_at is null), '[]'::jsonb)`),
  },
  ids: (ids) => inArray(MB.userId, ids),
  put(row, _context, before) {
    const { id, schoolId } = row;
    const out: SQL[] = [];
    // Update, then insert if absent: an upsert would need to read the new person before the membership makes them visible.
    if (!before || !same([before.name, before.email, before.grade], [row.name, row.email, row.grade])) {
      out.push(sql`update ${AU} set name = ${row.name}, email = ${row.email}, grade = ${row.grade}, updated_at = now() where ${AU.id} = ${id}`);
    }
    if (!before) {
      out.push(sql`insert into ${AU} (id, organization_id, name, email, grade)
        select ${id}::text, (select organization_id from school where id = ${schoolId}), ${row.name}::text, ${row.email}::text, ${row.grade}::integer
        where not exists (select 1 from app_user where id = ${id})`);
    }
    out.push(upsert(MB, [{ schoolId, userId: id, role: row.role, status: row.active ? "active" : "inactive", endedAt: row.active ? null : new Date(), updatedAt: new Date() }], {
      target: [MB.schoolId, MB.userId], set: { endedAt: sql`case when excluded.ended_at is not null then coalesce(${MB}.ended_at, excluded.ended_at) end` },
    }));
    if (!before || before.externalId !== row.externalId) {
      out.push(row.externalId === null
        ? sql`delete from external_identity where school_id = ${schoolId} and user_id = ${id} and provider = 'csv'`
        : upsert(XI, [{ schoolId, userId: id, provider: "csv", externalId: row.externalId }], { target: [XI.schoolId, XI.provider, XI.userId] }));
    }
    if (!before || !same(before.accommodations, row.accommodations)) {
      const labels = [...new Set(row.accommodations)];
      const staying = labels.length ? sql` and code not in (${list(labels.map((label) => sql`${label}`))})` : sql``;
      out.push(sql`update accommodation set ended_at = now() where school_id = ${schoolId} and student_id = ${id} and ended_at is null${staying}`);
      if (labels.length) {
        out.push(upsert(AC, labels.map((label, position) => ({ schoolId, studentId: id, code: label, label, position })), {
          target: [AC.schoolId, AC.studentId, AC.code], where: sql`ended_at is null`, fixed: ["schoolId", "label"],
        }));
      }
    }
    return out;
  },
  // Deleting the membership removes the learner's records; the person goes too when no other school knows them.
  remove: (id, { school }) => (school
    ? [sql`delete from membership where school_id = ${school} and user_id = ${id}`, sql`select ks_delete_orphan_user(${id})`]
    : [sql`delete from app_user where id = ${id}`]),
};

const AS = s.assignments;
const AL = s.assignmentLearners;
const ASSIGNMENT_STATUS = { open: "assigned", done: "completed", superseded: "withdrawn" } as const;
/** One record per learner is one assignment with one learner. */
const assignments: TableSpec<Tables["assignments"]> = {
  from: AS, order: AS.seq, access: "school", schoolColumn: AS.schoolId, learner: (r) => r.studentId,
  joins: [{ kind: "inner", table: AL, on: eq(AL.assignmentId, AS.id) }],
  fields: {
    id: custom(AS.id), classId: custom(AS.classroomId), studentId: custom(AL.studentId), type: custom(AS.type), skillId: custom(AS.skillKey), dueDate: custom(AS.dueDate),
    overrideReason: custom(AS.overrideReason), createdBy: custom(AS.createdBy, { read: (id: string | null) => id ?? "" }), createdAt: time(AS, AS.createdAt),
    status: custom(sql`case ${AL.status} when 'completed' then 'done' when 'withdrawn' then 'superseded' else 'open' end`, {
      match: (status: keyof typeof ASSIGNMENT_STATUS) => (status === "open" ? sql`${AL.status} not in ('completed', 'withdrawn')` : eq(AL.status, ASSIGNMENT_STATUS[status])),
    }),
  },
  ids: (ids) => inArray(AS.id, ids),
  put(row, context, before) {
    const schoolId = needSchool(context, AS);
    const out: SQL[] = [];
    if (!before || !same({ ...before, status: null }, { ...row, status: null })) {
      out.push(upsert(AS, [{
        id: row.id, schoolId, classroomId: row.classId, type: row.type, releaseId: release.id, skillKey: row.skillId, dueDate: row.dueDate, overrideReason: row.overrideReason,
        createdBy: row.createdBy || null, idempotencyKey: row.id, payloadHash: "", createdAt: date(row.createdAt),
      }], { target: [AS.id], fixed: ["schoolId", "releaseId", "idempotencyKey", "payloadHash"] }));
    }
    out.push(upsert(AL, [{ schoolId, assignmentId: row.id, studentId: row.studentId, status: ASSIGNMENT_STATUS[row.status], updatedAt: new Date() }], { target: [AL.assignmentId, AL.studentId], fixed: ["schoolId"] }));
    return out;
  },
  remove: (id) => [sql`delete from ${AS} where ${AS.id} = ${id}`],
};

/* ---------- curriculum: shared by all schools, except drafts ---------- */

const CU = s.curriculumReleases;
const releases: TableSpec<Tables["releases"]> = {
  ...single<Tables["releases"]>(CU, {
    order: CU.createdAt,
    fields: {
      id: plain(CU, CU.id), title: plain(CU, CU.title), framework: custom(FRAMEWORK_NAME), status: plain(CU, CU.status), publishedAt: time(CU, CU.publishedAt),
      publishedBy: plain(CU, CU.publishedBy), baseReleaseId: plain(CU, CU.baseReleaseId), note: plain(CU, CU.note), validation: plain(CU, CU.validation), retirements: plain(CU, CU.retirements),
    },
  }),
  insert: undefined,
  put: (row, _context, before) => (before ? updateRelease(row, before) : insertRelease(row)),
};
const releaseContents: TableSpec<Tables["releaseContents"]> = {
  ...single<Tables["releaseContents"]>(CU, {
    order: CU.createdAt,
    fields: {
      id: plain(CU, CU.id), framework: custom(FRAMEWORK_NAME), skills: custom(SKILLS_JSON, { read: readSkills }), items: custom(ITEMS_JSON, { read: readItems }),
      misconceptionLabels: custom(LABELS_JSON),
    },
  }),
  insert: undefined,
  put: (row) => insertContent(row),
};
const HD = s.curriculumHeads;
const curriculumHead = single<Tables["curriculumHead"]>(HD, {
  order: HD.updatedAt, extra: () => ({ updatedAt: new Date() }), fields: { id: plain(HD, HD.id), releaseId: plain(HD, HD.releaseId), revision: plain(HD, HD.revision) },
});
const DR = s.curriculumDrafts;
const curriculumDrafts = single<Tables["curriculumDrafts"]>(DR, {
  order: DR.seq,
  fields: {
    id: plain(DR, DR.id), schoolId: plain(DR, DR.schoolId), title: plain(DR, DR.title), note: plain(DR, DR.note), baseReleaseId: plain(DR, DR.baseReleaseId), status: plain(DR, DR.status),
    revision: plain(DR, DR.revision), createdBy: plain(DR, DR.createdBy), createdAt: time(DR, DR.createdAt), updatedAt: time(DR, DR.updatedAt), publishedReleaseId: plain(DR, DR.publishedReleaseId),
  },
});
const DS = s.curriculumDraftSkills;
const draftSkills = single<Tables["draftSkills"]>(DS, {
  order: DS.seq,
  fields: {
    id: plain(DS, DS.id), draftId: plain(DS, DS.draftId), schoolId: plain(DS, DS.schoolId), skillId: plain(DS, DS.skillKey), revision: plain(DS, DS.revision), content: plain(DS, DS.content),
    status: plain(DS, DS.status), authors: plain(DS, DS.authors), submittedBy: plain(DS, DS.submittedBy), submittedAt: time(DS, DS.submittedAt), reviewedBy: plain(DS, DS.reviewedBy),
    reviewedAt: time(DS, DS.reviewedAt), comment: plain(DS, DS.comment), updatedBy: plain(DS, DS.updatedBy), updatedAt: time(DS, DS.updatedAt),
  },
});
/** Written by publishing, never by a school's seed. */
const SHARED: (keyof Tables)[] = ["releases", "releaseContents", "curriculumHead"];

/** In dependency order: a full seed can be written front to back. */
export const SPECS: { [K in keyof Tables]: TableSpec<Tables[K]> } = {
  schools, users, classes, enrollments, assignments, sessions, responses, skillStates, placements, events, messages, flags, streaks, presence, activity,
  safetyContacts, safetyCases, deliveries, dataRequests, audit, idempotency, imports, outbox, authorizations, authSessions, credentials, accountTokens, inquiries, workerState,
  curriculumDrafts, draftSkills, releases, releaseContents, curriculumHead,
};
export const ALL_TABLES = Object.keys(SPECS) as (keyof Tables)[];
/** Tables that hold the records of schools. */
export const TABLE_NAMES = ALL_TABLES.filter((name) => !SHARED.includes(name));

/* ---------- reading ---------- */

const isColumn = (col: PgColumn | SQL): col is PgColumn => "mapFromDriverValue" in col;

export function condition(spec: TableSpec, key: string, value: unknown): SQL {
  const field = (spec.fields as Record<string, Field>)[key];
  if (!field) throw new Error(`Cannot filter ${getTableName(spec.from)} by ${key}.`);
  if (value === null) return sql`${field.col} is null`;
  return field.match ? field.match(value as never) : isColumn(field.col) ? eq(field.col, value) : sql`${field.col} = ${value}`;
}

/** Which rows a transaction limited to one school may touch, on top of row level security. */
export function visible(spec: TableSpec, { school }: Context): SQL | undefined {
  if (!school) return undefined;
  if (spec.schoolColumn) return eq(spec.schoolColumn, school);
  return spec.userColumn ? sql`${spec.userColumn} in (select user_id from membership where school_id = ${school})` : undefined;
}

function selectAs(columns: Record<string, unknown>, spec: TableSpec, where: (SQL | undefined)[]): SQL {
  let query = builder.select(columns as Record<string, PgColumn>).from(spec.from).$dynamic();
  for (const join of spec.joins ?? []) query = (join.kind === "inner" ? query.innerJoin(join.table, join.on) : query.leftJoin(join.table, join.on)) as typeof query;
  return query.where(and(spec.only, ...where)).orderBy(asc(spec.order)).getSQL();
}

export const select = (spec: TableSpec, where: (SQL | undefined)[]): SQL =>
  selectAs(Object.fromEntries(Object.entries(spec.fields as Record<string, Field>).map(([key, f]) => [key, isColumn(f.col) ? f.col : f.col.as(key)])), spec, where);

/**
 * Several reads as one statement. The result is one row with a list of rows for each. A server answers each statement
 * in its own packet and a quiet connection may only send about ten before it waits a round trip for the client, so
 * sixteen small reads took two round trips and one takes one.
 */
export function selectTogether(reads: { spec: TableSpec; where: SQL }[]): SQL {
  const lists = reads.map(({ spec, where }) => {
    const row = sql`json_build_array(${sql.join(Object.values(spec.fields as Record<string, Field>).map((f) => sql`${f.col}`), sql`, `)})`;
    return sql`(select coalesce(json_agg(found.row), '[]'::json) from (${selectAs({ row: row.as("row") }, spec, [where])}) found)`;
  });
  return sql`select ${sql.join(lists, sql`, `)}`;
}

export function decode<T>(spec: TableSpec, row: unknown[]): T {
  return Object.fromEntries(Object.entries(spec.fields as Record<string, Field>).map(([key, field], i) => {
    const value = row[i] === null || row[i] === undefined ? null : isColumn(field.col) ? field.col.mapFromDriverValue(row[i]) : row[i];
    return [key, field.read ? field.read(value as never) : value];
  })) as T;
}
