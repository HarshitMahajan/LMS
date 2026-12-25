/** Verified learner deletion. Run inside withSchoolSystem after the data request has been verified. */
import { and, eq, inArray, or, sql } from "drizzle-orm";
import type { PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as s from "./schema";
import type { Tx } from "./tenant";

export interface DeletionResult {
  /** Stored export files the caller must remove from object storage. */
  objectKeys: string[];
  /** Safety cases kept under a retention hold. When above zero the learner is pseudonymized, not removed. */
  retainedSafetyCases: number;
  receipt: string;
}

export async function deleteLearner<Q extends PgQueryResultHKT>(
  tx: Tx<Q>,
  input: { schoolId: string; studentId: string; dataRequestId: string; actorId: string },
): Promise<DeletionResult> {
  const { schoolId, studentId, dataRequestId, actorId } = input;
  const [request] = await tx.select().from(s.dataRequests).where(and(
    eq(s.dataRequests.id, dataRequestId), eq(s.dataRequests.schoolId, schoolId), eq(s.dataRequests.studentId, studentId),
  )).for("update");
  if (!request || request.type !== "deletion" || request.status !== "verified") {
    throw new Error("A verified deletion request for this learner is required.");
  }
  const [member] = await tx.select().from(s.memberships)
    .where(and(eq(s.memberships.schoolId, schoolId), eq(s.memberships.userId, studentId)));
  if (!member || member.role !== "student") throw new Error("No student with that id in this school.");

  const jobIds = (await tx.select({ id: s.exportJobSubjects.exportJobId }).from(s.exportJobSubjects)
    .where(and(eq(s.exportJobSubjects.schoolId, schoolId), eq(s.exportJobSubjects.studentId, studentId)))).map((r) => r.id);
  const jobs = jobIds.length
    ? await tx.update(s.exportJobs).set({ status: "revoked" }).where(inArray(s.exportJobs.id, jobIds)).returning({ key: s.exportJobs.objectKey })
    : [];

  const identities = await tx.select({ externalId: s.externalIdentities.externalId }).from(s.externalIdentities)
    .where(and(eq(s.externalIdentities.schoolId, schoolId), eq(s.externalIdentities.userId, studentId)));
  await tx.delete(s.rosterImportRows).where(and(eq(s.rosterImportRows.schoolId, schoolId), or(
    eq(s.rosterImportRows.studentId, studentId),
    identities.length ? inArray(s.rosterImportRows.externalId, identities.map((r) => r.externalId)) : sql`false`,
  )));
  // Uploaded files are kept for a day and list whole classes by name.
  await tx.update(s.rosterImports).set({ csv: "", preview: sql`jsonb_set(${s.rosterImports.preview}, '{rows}', '[]')` }).where(and(eq(s.rosterImports.schoolId, schoolId), sql`${s.rosterImports.csv} <> ''`));
  await tx.delete(s.outboxEvents).where(and(eq(s.outboxEvents.schoolId, schoolId), or(
    eq(s.outboxEvents.subjectId, studentId), eq(s.outboxEvents.actorId, studentId),
  )));

  await tx.delete(s.safetyCases).where(and(
    eq(s.safetyCases.schoolId, schoolId), eq(s.safetyCases.studentId, studentId),
    sql`(${s.safetyCases.retentionHoldUntil} is null or ${s.safetyCases.retentionHoldUntil} <= now())`,
  ));
  const held = await tx.select().from(s.safetyCases)
    .where(and(eq(s.safetyCases.schoolId, schoolId), eq(s.safetyCases.studentId, studentId)));

  // Sign-in is revoked either way. auth_session is not reachable by the app role except through this function.
  await tx.execute(sql`select ks_revoke_sign_in(${studentId})`);

  if (held.length === 0) {
    // Cascades to enrollment, identities, assignments, sessions, attempts, evidence, mastery, tutor and flags.
    await tx.delete(s.memberships).where(eq(s.memberships.id, member.id));
    await tx.execute(sql`select ks_delete_orphan_user(${studentId})`);
  } else {
    // Keep only the membership anchor and the held cases.
    // Sessions first: that cascades attempts, their responses, tutor sessions and placement.
    for (const table of [s.learningSessions, s.itemResponses, s.tutorMessages, s.learnerPlacements, s.learnerRevisions, s.assignmentLearners, s.attentionFlags, s.activityIntervals] as const) {
      await tx.delete(table).where(and(eq(table.schoolId, schoolId), eq(table.studentId, studentId)));
    }
    for (const table of [s.enrollments, s.externalIdentities] as const) {
      await tx.delete(table).where(and(eq(table.schoolId, schoolId), eq(table.userId, studentId)));
    }
    for (const table of [s.accommodations, s.progressEvidence, s.masteryProjections, s.practiceStreaks, s.learnerPresence, s.learningEvents, s.writingDrafts] as const) {
      await tx.delete(table).where(and(eq(table.schoolId, schoolId), eq(table.studentId, studentId)));
    }
    await tx.update(s.memberships).set({ status: "inactive", endedAt: new Date() }).where(eq(s.memberships.id, member.id));
    await tx.update(s.users).set({ name: "Removed learner", email: null, grade: null }).where(eq(s.users.id, studentId));
  }

  const receipt = `DEL-${request.id}`;
  await tx.update(s.dataRequests).set({
    status: "completed", completedAt: new Date(), receipt, studentName: null,
    retentionExceptions: held.map((c) => ({ record: `safety_case:${c.id}`, reason: c.retentionHoldReason ?? "", until: c.retentionHoldUntil!.toISOString() })),
  }).where(eq(s.dataRequests.id, request.id));
  await tx.insert(s.auditEvents).values({
    schoolId, actorId, actorRole: "school_admin", action: "learner.deleted", targetType: "data_request", targetId: request.id,
    metadata: { retainedSafetyCases: held.length, revokedExports: jobIds.length },
  });
  return { objectKeys: jobs.flatMap((j) => (j.key ? [j.key] : [])), retainedSafetyCases: held.length, receipt };
}
