/** Applies every migration to embedded Postgres and checks that the key invariants reject bad data. */
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { deleteLearner } from "../../src/db/deletion";
import * as s from "../../src/db/schema";
import { withSchoolSystem, withTenant } from "../../src/db/tenant";

const migrationsFolder = fileURLToPath(new URL("../../drizzle", import.meta.url));
const client = new PGlite();
const db = drizzle(client, { schema: s });

/** Asserts the database refused a write, naming the constraint or message that did it. */
async function rejects(work: PromiseLike<unknown>, expected: RegExp) {
  const error = await Promise.resolve(work).then(() => null, (e: unknown) => e as Error & { cause?: Error });
  expect(error, `expected a rejection matching ${expected}`).not.toBeNull();
  expect(`${error!.message} ${error!.cause?.message ?? ""}`).toMatch(expected);
}

const lesson = { intro: "i", workedExample: { problem: "p", steps: ["s"], answer: "1" }, keyIdea: "k" };
const session = (over: Partial<typeof s.learningSessions.$inferInsert> = {}) =>
  ({ id: "ls1", schoolId: "sch1", studentId: "stu1", assignmentId: "as1", classroomId: "cls1", kind: "skill", releaseId: "rel1", skillVersionId: "sv1", phase: "check", ...over }) as const;
const response = (over: Partial<typeof s.itemResponses.$inferInsert> = {}) =>
  ({ schoolId: "sch1", studentId: "stu1", attemptId: "att1", itemVersionId: "iv1", requestId: "request-0001", sequence: 1, answer: "15", ...over });
const flag = (over: Partial<typeof s.attentionFlags.$inferInsert> = {}) =>
  ({ schoolId: "sch1", classroomId: "cls1", studentId: "stu1", assignmentId: "as1", type: "struggle", title: "Needs help", reason: "3 errors", ...over }) as const;

beforeAll(async () => {
  await migrate(db, { migrationsFolder });

  await db.insert(s.organizations).values({ id: "org1", name: "District" });
  await db.insert(s.schools).values([{ id: "sch1", organizationId: "org1", name: "North" }, { id: "sch2", organizationId: "org1", name: "South" }]);
  const people = [
    ["stu1", "sch1", "student"], ["stu2", "sch1", "student"], ["tea1", "sch1", "teacher"], ["tea2", "sch1", "teacher"],
    ["adm1", "sch1", "school_admin"], ["saf1", "sch1", "safety"], ["stu9", "sch2", "student"],
  ] as const;
  await db.insert(s.users).values(people.map(([id]) => ({ id, organizationId: "org1", name: `Synthetic ${id}` })));
  await db.insert(s.memberships).values(people.map(([userId, schoolId, role]) => ({ userId, schoolId, role })));
  await db.insert(s.classrooms).values([
    { id: "cls1", schoolId: "sch1", name: "Math A", grade: 6, period: "1" },
    { id: "cls2", schoolId: "sch1", name: "Math B", grade: 6, period: "2" },
  ]);
  await db.insert(s.enrollments).values([
    { schoolId: "sch1", classroomId: "cls1", userId: "stu1", role: "student" },
    { schoolId: "sch1", classroomId: "cls1", userId: "tea1", role: "teacher" },
    { schoolId: "sch1", classroomId: "cls2", userId: "stu2", role: "student" },
    { schoolId: "sch1", classroomId: "cls2", userId: "tea2", role: "teacher" },
  ]);
  await db.insert(s.externalIdentities).values({ schoolId: "sch1", userId: "stu1", externalId: "EXT-1" });

  await db.insert(s.frameworkVersions).values({ id: "fw1", code: "CCSS-M", name: "Math", jurisdiction: "US", version: "2010" });
  await db.insert(s.curriculumReleases).values([
    { id: "rel1", title: "R1", frameworkVersionId: "fw1" },
    { id: "rel2", title: "R2", frameworkVersionId: "fw1" },
  ]);
  await db.insert(s.skills).values([{ key: "a" }, { key: "b" }, { key: "c" }]);
  const skill = { position: 1, strand: "ratios", title: "t", objective: "o", grade: 6, lesson } as const;
  await db.insert(s.skillVersions).values([
    { id: "sv1", releaseId: "rel1", skillKey: "a", ...skill },
    { id: "sv2", releaseId: "rel1", skillKey: "b", ...skill },
    { id: "sv3", releaseId: "rel1", skillKey: "c", ...skill },
    { id: "sv9", releaseId: "rel2", skillKey: "a", ...skill },
  ]);
  await db.insert(s.itemFamilies).values([{ id: "fam1", skillKey: "a" }, { id: "fam2", skillKey: "a" }]);
  const item = { skillVersionId: "sv1", pool: "check", form: "A", band: 2, responseType: "whole_number", prompt: "?", status: "approved" } as const;
  await db.insert(s.itemVersions).values([
    { id: "iv1", releaseId: "rel1", itemKey: "i1", familyId: "fam1", ...item },
    { id: "iv2", releaseId: "rel1", itemKey: "i2", familyId: "fam2", ...item },
  ]);
  await db.insert(s.itemAnswerKeys).values({ itemVersionId: "iv1", answer: "15", explanation: "x" });

  await db.insert(s.assignments).values({ id: "as1", schoolId: "sch1", classroomId: "cls1", type: "skill", releaseId: "rel1", skillKey: "a", createdBy: "tea1", idempotencyKey: "idem-0001", payloadHash: "h" });
  await db.insert(s.assignmentLearners).values({ schoolId: "sch1", assignmentId: "as1", studentId: "stu1" });
  await db.insert(s.learningSessions).values(session());
  await db.insert(s.attempts).values({ id: "att1", schoolId: "sch1", studentId: "stu1", sessionId: "ls1", releaseId: "rel1", skillVersionId: "sv1", kind: "check", form: "A", policyVersion: "pilot-2026.1", policy: {} });
  await db.insert(s.attemptItems).values({ schoolId: "sch1", studentId: "stu1", attemptId: "att1", releaseId: "rel1", itemVersionId: "iv1", sequence: 1 });
  await db.insert(s.itemResponses).values(response());
  await db.insert(s.attentionFlags).values(flag({ id: "flag1" }));
  await db.insert(s.tutorSessions).values({ id: "ts1", schoolId: "sch1", studentId: "stu1", sessionId: "ls1" });
});

afterAll(async () => {
  await client.close();
});

describe("migrations", () => {
  it("applies every migration file and is safe to run again", async () => {
    const files = readdirSync(migrationsFolder).filter((f) => f.endsWith(".sql"));
    const applied = await client.query<{ n: number }>("select count(*)::int as n from drizzle.__drizzle_migrations");
    expect(applied.rows[0].n).toBe(files.length);
    for (const file of files) expect(readFileSync(`${migrationsFolder}/${file}`, "utf8").length).toBeGreaterThan(0);
    await migrate(db, { migrationsFolder });
  });

  it("enables row level security on every table that holds tenant data", async () => {
    const unprotected = await client.query<{ relname: string }>(`
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      join pg_attribute a on a.attrelid = c.oid and a.attname = 'school_id' and not a.attisdropped
      where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity and c.relname <> 'auth_session'`);
    expect(unprotected.rows).toEqual([]);
  });
});

describe("idempotency and uniqueness", () => {
  it("rejects a duplicate request id and a duplicate sequence", async () => {
    await rejects(db.insert(s.itemResponses).values(response({ sequence: 2 })), /item_response_request_uq/);
    await rejects(db.insert(s.itemResponses).values(response({ requestId: "request-0002" })), /item_response_sequence_uq/);
  });

  it("allows one unresolved flag per type, learner and assignment", async () => {
    await rejects(db.insert(s.attentionFlags).values(flag()), /attention_flag_one_open_uq/);
    await db.update(s.attentionFlags).set({ status: "acknowledged" }).where(sql`id = 'flag1'`);
    await rejects(db.insert(s.attentionFlags).values(flag()), /attention_flag_one_open_uq/);
    await db.insert(s.attentionFlags).values(flag({ type: "idle" }));
    await db.update(s.attentionFlags).set({ status: "resolved", resolvedAt: new Date() }).where(sql`id = 'flag1'`);
    await db.insert(s.attentionFlags).values(flag());
  });

  it("still allows only one unresolved flag when there is no assignment", async () => {
    await db.insert(s.attentionFlags).values(flag({ type: "bank_exhausted", assignmentId: null }));
    await rejects(db.insert(s.attentionFlags).values(flag({ type: "bank_exhausted", assignmentId: null })), /attention_flag_one_open_uq/);
  });

  it("rejects a second open session, a replayed assignment key and a reused external id", async () => {
    await rejects(db.insert(s.learningSessions).values(session({ id: "ls2" })), /learning_session_open_uq/);
    await rejects(db.insert(s.assignments).values({ schoolId: "sch1", classroomId: "cls1", type: "placement", releaseId: "rel1", createdBy: "tea1", idempotencyKey: "idem-0001", payloadHash: "h2" }), /assignment_idempotency_uq/);
    await rejects(db.insert(s.externalIdentities).values({ schoolId: "sch1", userId: "stu2", externalId: "EXT-1" }), /external_identity_external_uq/);
  });
});

describe("cross-reference foreign keys", () => {
  it("keeps learner data inside one school", async () => {
    await rejects(db.insert(s.enrollments).values({ schoolId: "sch1", classroomId: "cls1", userId: "stu9", role: "student" }), /enrollment_member_fk/);
    await rejects(db.insert(s.assignmentLearners).values({ schoolId: "sch1", assignmentId: "as1", studentId: "stu9" }), /assignment_learner_member_fk/);
    await rejects(db.insert(s.masteryProjections).values({ schoolId: "sch1", studentId: "stu9", skillKey: "a" }), /mastery_projection_member_fk/);
    await rejects(db.insert(s.itemResponses).values(response({ studentId: "stu2", requestId: "request-0003", sequence: 3 })), /item_response_scope_fk/);
  });

  it("requires a session to belong to an assigned learner", async () => {
    await rejects(db.insert(s.learningSessions).values(session({ id: "ls3", studentId: "stu2" })), /learning_session_learner_fk/);
  });

  it("keeps a session's skill and release consistent, and its result final", async () => {
    await rejects(db.insert(s.learningSessions).values(session({ id: "ls4", assignmentId: null, skillKey: "b" })), /learning_session_skill_matches/);
    await rejects(db.transaction(async (tx) => {
      const result = { passed: true } as unknown as typeof s.learningSessions.$inferInsert["result"];
      await tx.update(s.learningSessions).set({ result }).where(sql`id = 'ls1'`);
      await tx.update(s.learningSessions).set({ phase: "result" }).where(sql`id = 'ls1'`);
      await tx.update(s.learningSessions).set({ answers: { q: "1" } }).where(sql`id = 'ls1'`);
    }), /already has a result/);
  });

  it("pins attempts to the items and release they started with", async () => {
    await rejects(db.insert(s.itemResponses).values(response({ itemVersionId: "iv2", requestId: "request-0004", sequence: 4 })), /item_response_attempt_item_fk/);
    await rejects(db.insert(s.attemptItems).values({ schoolId: "sch1", studentId: "stu1", attemptId: "att1", releaseId: "rel2", itemVersionId: "iv2", sequence: 9 }), /attempt_item_(attempt|item)_fk/);
    await rejects(db.insert(s.prerequisiteEdges).values({ releaseId: "rel1", skillVersionId: "sv1", prerequisiteSkillVersionId: "sv9" }), /prerequisite_edge_prereq_fk/);
  });
});

describe("curriculum invariants", () => {
  it("rejects self-edges and hard cycles", async () => {
    await rejects(db.insert(s.prerequisiteEdges).values({ releaseId: "rel1", skillVersionId: "sv1", prerequisiteSkillVersionId: "sv1" }), /prerequisite_edge_no_self/);
    await db.insert(s.prerequisiteEdges).values([
      { releaseId: "rel1", skillVersionId: "sv2", prerequisiteSkillVersionId: "sv1" },
      { releaseId: "rel1", skillVersionId: "sv3", prerequisiteSkillVersionId: "sv2" },
    ]);
    await rejects(db.insert(s.prerequisiteEdges).values({ releaseId: "rel1", skillVersionId: "sv1", prerequisiteSkillVersionId: "sv3" }), /cycle/);
  });

  it("freezes a published release but lets an item be retired", async () => {
    await db.update(s.curriculumReleases).set({ status: "published", publishedAt: new Date() }).where(sql`id = 'rel1'`);
    await rejects(db.update(s.itemVersions).set({ prompt: "changed" }).where(sql`id = 'iv1'`), /immutable/);
    await rejects(db.update(s.itemAnswerKeys).set({ answer: "16" }).where(sql`item_version_id = 'iv1'`), /immutable/);
    await rejects(db.delete(s.curriculumReleases).where(sql`id = 'rel1'`), /immutable/);
    await db.update(s.itemVersions).set({ status: "retired" }).where(sql`id = 'iv2'`);
  });

  it("rejects values outside the shared enums", async () => {
    await rejects(client.query("update membership set role = 'parent' where user_id = 'stu1'"), /membership_role_valid/);
    await rejects(client.query("update learning_session set phase = 'quiz' where id = 'ls1'"), /learning_session_phase_valid/);
  });
});

describe("row level security", () => {
  const sessionsSeenBy = (userId: string, schoolId = "sch1") =>
    withTenant(db, { schoolId, userId }, (tx) => tx.select().from(s.learningSessions)).then((rows) => rows.length);

  it("scopes learner rows to the learner, their teacher and the school admin", async () => {
    expect(await sessionsSeenBy("stu1")).toBe(1);
    expect(await sessionsSeenBy("tea1")).toBe(1);
    expect(await sessionsSeenBy("adm1")).toBe(1);
    expect(await sessionsSeenBy("stu2")).toBe(0);
    expect(await sessionsSeenBy("tea2")).toBe(0);
    expect(await sessionsSeenBy("saf1")).toBe(0);
    expect(await sessionsSeenBy("stu9", "sch2")).toBe(0);
    expect(await sessionsSeenBy("adm1", "sch2")).toBe(0);
  });

  it("hides answer keys and flags from students and blocks forged mastery", async () => {
    const asStudent = <T>(run: Parameters<typeof withTenant<never, T>>[2]) => withTenant(db, { schoolId: "sch1", userId: "stu1" }, run as never) as Promise<T>;
    expect(await asStudent<unknown[]>((tx) => tx.select().from(s.itemAnswerKeys))).toEqual([]);
    expect(await asStudent<unknown[]>((tx) => tx.select().from(s.attentionFlags))).toEqual([]);
    await rejects(asStudent((tx) => tx.insert(s.masteryProjections).values({ schoolId: "sch1", studentId: "stu1", skillKey: "a", status: "validated", validatedAt: new Date() })), /row-level security/);
    expect(await withSchoolSystem(db, "sch1", (tx) => tx.select().from(s.itemAnswerKeys))).toHaveLength(1);
  });

  it("keeps restricted safety messages out of teacher transcripts", async () => {
    await db.insert(s.tutorMessages).values({ schoolId: "sch1", studentId: "stu1", tutorSessionId: "ts1", requestId: "request-safe", role: "student", text: "synthetic", restricted: true });
    const seenBy = (userId: string) => withTenant(db, { schoolId: "sch1", userId }, (tx) => tx.select().from(s.tutorMessages)).then((r) => r.length);
    expect(await seenBy("stu1")).toBe(1);
    expect(await seenBy("saf1")).toBe(1);
    expect(await seenBy("tea1")).toBe(0);
    expect(await seenBy("adm1")).toBe(0);
  });

  it("cuts access as soon as a teacher's membership is deactivated", async () => {
    await db.update(s.memberships).set({ status: "inactive" }).where(sql`user_id = 'tea1'`);
    expect(await sessionsSeenBy("tea1")).toBe(0);
    await db.update(s.memberships).set({ status: "active" }).where(sql`user_id = 'tea1'`);
  });
});

describe("finalization and verified deletion", () => {
  it("freezes a submitted attempt and records one progression event", async () => {
    await db.update(s.attempts).set({ status: "submitted", submittedAt: new Date(), score: 1, total: 1, outcome: "validated" }).where(sql`id = 'att1'`);
    await rejects(db.insert(s.itemResponses).values(response({ requestId: "request-0005", sequence: 5 })), /already submitted/);
    await rejects(db.update(s.attempts).set({ score: 0 }).where(sql`id = 'att1'`), /already submitted/);
    const evidence = { schoolId: "sch1", studentId: "stu1", skillKey: "a", releaseId: "rel1", attemptId: "att1", kind: "check_passed", policyVersion: "pilot-2026.1" } as const;
    await db.insert(s.progressEvidence).values(evidence);
    await rejects(db.insert(s.progressEvidence).values(evidence), /progress_evidence_attempt_uq/);
    await rejects(client.query("update progress_evidence set score = 0"), /append-only/);
  });

  it("removes a learner completely and leaves a receipt and audit record", async () => {
    await db.insert(s.safetyCases).values({ id: "case1", schoolId: "sch1", studentId: "stu1", category: "other", excerpt: "synthetic" });
    await db.insert(s.exportJobs).values({ id: "ex1", schoolId: "sch1", classroomId: "cls1", requestedBy: "tea1", kind: "class_report_csv", scope: {}, objectKey: "exports/ex1.csv" });
    await db.insert(s.exportJobSubjects).values({ schoolId: "sch1", exportJobId: "ex1", studentId: "stu1" });
    await db.insert(s.authSessions).values({ userId: "stu1", schoolId: "sch1", tokenHash: "hash", expiresAt: new Date(Date.now() + 60_000) });
    await db.insert(s.dataRequests).values({ id: "dr1", schoolId: "sch1", type: "deletion", status: "verified", studentId: "stu1", studentName: "Synthetic stu1", requestedBy: "Guardian" });

    // A bare delete is refused while a safety case still points at the learner.
    await rejects(db.delete(s.memberships).where(sql`user_id = 'stu1'`), /safety_case_member_fk/);

    const result = await withSchoolSystem(db, "sch1", (tx) => deleteLearner(tx, { schoolId: "sch1", studentId: "stu1", dataRequestId: "dr1", actorId: "adm1" }));
    expect(result).toMatchObject({ objectKeys: ["exports/ex1.csv"], retainedSafetyCases: 0 });

    for (const table of ["membership", "enrollment", "external_identity", "assignment_learner", "learning_session", "attempt",
      "item_response", "progress_evidence", "attention_flag", "tutor_message", "tutor_session", "safety_case", "export_job_subject"]) {
      const column = ["membership", "enrollment", "external_identity"].includes(table) ? "user_id" : "student_id";
      const left = await client.query<{ n: number }>(`select count(*)::int as n from ${table} where ${column} = 'stu1'`);
      expect(left.rows[0].n, table).toBe(0);
    }
    const counts = await client.query<{ users: number; sessions: number; audit: number; name: string | null }>(`select
      (select count(*)::int from app_user where id = 'stu1') as users,
      (select count(*)::int from auth_session where user_id = 'stu1') as sessions,
      (select count(*)::int from audit_event where action = 'learner.deleted') as audit,
      (select student_name from data_request where id = 'dr1') as name`);
    expect(counts.rows[0]).toEqual({ users: 0, sessions: 0, audit: 1, name: null });
    await rejects(client.query("delete from audit_event"), /retention job/);
  });

  it("pseudonymizes instead when a safety case is under a retention hold", async () => {
    await db.insert(s.safetyCases).values({ id: "case2", schoolId: "sch1", studentId: "stu2", category: "other", excerpt: "synthetic", retentionHoldUntil: new Date(Date.now() + 86_400_000), retentionHoldReason: "Open matter" });
    await db.insert(s.dataRequests).values({ id: "dr2", schoolId: "sch1", type: "deletion", status: "verified", studentId: "stu2", requestedBy: "Guardian" });
    await db.insert(s.learningSessions).values(session({ id: "ls-held", studentId: "stu2", classroomId: "cls2", assignmentId: null }));
    await db.insert(s.tutorMessages).values({ schoolId: "sch1", studentId: "stu2", sessionId: "ls-held", role: "student", text: "synthetic" });
    await db.insert(s.itemResponses).values({ schoolId: "sch1", studentId: "stu2", sessionId: "ls-held", answer: "1" });
    await db.insert(s.learnerPlacements).values({ schoolId: "sch1", studentId: "stu2", at: new Date(), observations: [], estimates: [] });
    await db.insert(s.credentials).values({ userId: "stu2", secretHash: "synthetic" });
    const result = await withSchoolSystem(db, "sch1", (tx) => deleteLearner(tx, { schoolId: "sch1", studentId: "stu2", dataRequestId: "dr2", actorId: "adm1" }));
    expect(result.retainedSafetyCases).toBe(1);
    const row = await client.query<{ name: string; status: string }>("select u.name, m.status from app_user u join membership m on m.user_id = u.id where u.id = 'stu2'");
    expect(row.rows[0]).toEqual({ name: "Removed learner", status: "inactive" });
    for (const table of ["learning_session", "tutor_message", "item_response", "learner_placement"]) {
      expect((await client.query(`select 1 from ${table} where student_id = 'stu2'`)).rows, table).toEqual([]);
    }
    expect((await client.query("select 1 from credential where user_id = 'stu2'")).rows).toEqual([]);
  });
});
