/** Query-builder relations for the access paths the API uses. Integrity lives in the foreign keys. */
import { relations } from "drizzle-orm";
import { curriculumReleases, itemAnswerKeys, itemFamilies, itemVersions, prerequisiteEdges, skillStandards, skillVersions, standards } from "./curriculum";
import { accommodations, classrooms, enrollments, externalIdentities, memberships, organizations, schools, users } from "./identity";
import { assignmentLearners, assignments, attemptItems, attempts, itemResponses, learningSessions, masteryProjections, placementSnapshots, progressEvidence } from "./learning";
import { attentionFlags, exportJobs, exportJobSubjects, notificationDeliveries, rosterImportRows, rosterImports, safetyCases, tutorMessages, tutorSessions } from "./operations";
import { childProfiles, entitlements, households } from "./phase2";

export const organizationRelations = relations(organizations, ({ many }) => ({ schools: many(schools) }));
export const schoolRelations = relations(schools, ({ one, many }) => ({
  organization: one(organizations, { fields: [schools.organizationId], references: [organizations.id] }),
  classrooms: many(classrooms),
  memberships: many(memberships),
}));
export const userRelations = relations(users, ({ many }) => ({ memberships: many(memberships) }));
export const membershipRelations = relations(memberships, ({ one, many }) => ({
  user: one(users, { fields: [memberships.userId], references: [users.id] }),
  school: one(schools, { fields: [memberships.schoolId], references: [schools.id] }),
  enrollments: many(enrollments),
  externalIdentities: many(externalIdentities),
  accommodations: many(accommodations),
  mastery: many(masteryProjections),
}));
export const classroomRelations = relations(classrooms, ({ one, many }) => ({
  school: one(schools, { fields: [classrooms.schoolId], references: [schools.id] }),
  enrollments: many(enrollments),
  assignments: many(assignments),
  flags: many(attentionFlags),
}));
export const enrollmentRelations = relations(enrollments, ({ one }) => ({
  classroom: one(classrooms, { fields: [enrollments.classroomId], references: [classrooms.id] }),
  member: one(memberships, { fields: [enrollments.schoolId, enrollments.userId], references: [memberships.schoolId, memberships.userId] }),
}));
export const externalIdentityRelations = relations(externalIdentities, ({ one }) => ({
  member: one(memberships, { fields: [externalIdentities.schoolId, externalIdentities.userId], references: [memberships.schoolId, memberships.userId] }),
}));
export const accommodationRelations = relations(accommodations, ({ one }) => ({
  member: one(memberships, { fields: [accommodations.schoolId, accommodations.studentId], references: [memberships.schoolId, memberships.userId] }),
}));

export const releaseRelations = relations(curriculumReleases, ({ many }) => ({ skillVersions: many(skillVersions) }));
export const skillVersionRelations = relations(skillVersions, ({ one, many }) => ({
  release: one(curriculumReleases, { fields: [skillVersions.releaseId], references: [curriculumReleases.id] }),
  standards: many(skillStandards),
  items: many(itemVersions),
  prerequisites: many(prerequisiteEdges, { relationName: "edgeSkill" }),
  unlocks: many(prerequisiteEdges, { relationName: "edgePrerequisite" }),
}));
export const skillStandardRelations = relations(skillStandards, ({ one }) => ({
  skillVersion: one(skillVersions, { fields: [skillStandards.skillVersionId], references: [skillVersions.id] }),
  standard: one(standards, { fields: [skillStandards.standardId], references: [standards.id] }),
}));
export const prerequisiteEdgeRelations = relations(prerequisiteEdges, ({ one }) => ({
  skill: one(skillVersions, { relationName: "edgeSkill", fields: [prerequisiteEdges.skillVersionId], references: [skillVersions.id] }),
  prerequisite: one(skillVersions, { relationName: "edgePrerequisite", fields: [prerequisiteEdges.prerequisiteSkillVersionId], references: [skillVersions.id] }),
}));
export const itemVersionRelations = relations(itemVersions, ({ one }) => ({
  skillVersion: one(skillVersions, { fields: [itemVersions.skillVersionId], references: [skillVersions.id] }),
  family: one(itemFamilies, { fields: [itemVersions.familyId], references: [itemFamilies.id] }),
  answerKey: one(itemAnswerKeys),
}));
export const itemAnswerKeyRelations = relations(itemAnswerKeys, ({ one }) => ({
  item: one(itemVersions, { fields: [itemAnswerKeys.itemVersionId], references: [itemVersions.id] }),
}));

export const assignmentRelations = relations(assignments, ({ one, many }) => ({
  classroom: one(classrooms, { fields: [assignments.classroomId], references: [classrooms.id] }),
  learners: many(assignmentLearners),
}));
export const assignmentLearnerRelations = relations(assignmentLearners, ({ one, many }) => ({
  assignment: one(assignments, { fields: [assignmentLearners.assignmentId], references: [assignments.id] }),
  sessions: many(learningSessions),
}));
export const learningSessionRelations = relations(learningSessions, ({ one, many }) => ({
  learner: one(assignmentLearners, { fields: [learningSessions.assignmentId, learningSessions.studentId], references: [assignmentLearners.assignmentId, assignmentLearners.studentId] }),
  skillVersion: one(skillVersions, { fields: [learningSessions.skillVersionId], references: [skillVersions.id] }),
  attempts: many(attempts),
  tutorSession: one(tutorSessions),
}));
export const attemptRelations = relations(attempts, ({ one, many }) => ({
  session: one(learningSessions, { fields: [attempts.sessionId], references: [learningSessions.id] }),
  items: many(attemptItems),
  responses: many(itemResponses),
  placement: many(placementSnapshots),
  evidence: many(progressEvidence),
}));
export const attemptItemRelations = relations(attemptItems, ({ one }) => ({
  attempt: one(attempts, { fields: [attemptItems.attemptId], references: [attempts.id] }),
  item: one(itemVersions, { fields: [attemptItems.itemVersionId], references: [itemVersions.id] }),
}));
export const itemResponseRelations = relations(itemResponses, ({ one }) => ({
  attempt: one(attempts, { fields: [itemResponses.attemptId], references: [attempts.id] }),
}));
export const placementSnapshotRelations = relations(placementSnapshots, ({ one }) => ({
  attempt: one(attempts, { fields: [placementSnapshots.attemptId], references: [attempts.id] }),
}));
export const progressEvidenceRelations = relations(progressEvidence, ({ one }) => ({
  attempt: one(attempts, { fields: [progressEvidence.attemptId], references: [attempts.id] }),
}));
export const masteryRelations = relations(masteryProjections, ({ one }) => ({
  member: one(memberships, { fields: [masteryProjections.schoolId, masteryProjections.studentId], references: [memberships.schoolId, memberships.userId] }),
}));

export const tutorSessionRelations = relations(tutorSessions, ({ one, many }) => ({
  session: one(learningSessions, { fields: [tutorSessions.sessionId], references: [learningSessions.id] }),
  messages: many(tutorMessages),
}));
export const tutorMessageRelations = relations(tutorMessages, ({ one }) => ({
  tutorSession: one(tutorSessions, { fields: [tutorMessages.tutorSessionId], references: [tutorSessions.id] }),
}));
export const attentionFlagRelations = relations(attentionFlags, ({ one }) => ({
  classroom: one(classrooms, { fields: [attentionFlags.classroomId], references: [classrooms.id] }),
  student: one(users, { fields: [attentionFlags.studentId], references: [users.id] }),
}));
export const safetyCaseRelations = relations(safetyCases, ({ one, many }) => ({
  student: one(users, { fields: [safetyCases.studentId], references: [users.id] }),
  deliveries: many(notificationDeliveries),
}));
export const notificationDeliveryRelations = relations(notificationDeliveries, ({ one }) => ({
  safetyCase: one(safetyCases, { fields: [notificationDeliveries.safetyCaseId], references: [safetyCases.id] }),
}));
export const exportJobRelations = relations(exportJobs, ({ many }) => ({ subjects: many(exportJobSubjects) }));
export const exportJobSubjectRelations = relations(exportJobSubjects, ({ one }) => ({
  job: one(exportJobs, { fields: [exportJobSubjects.exportJobId], references: [exportJobs.id] }),
}));
export const rosterImportRelations = relations(rosterImports, ({ many }) => ({ rows: many(rosterImportRows) }));
export const rosterImportRowRelations = relations(rosterImportRows, ({ one }) => ({
  import: one(rosterImports, { fields: [rosterImportRows.importId], references: [rosterImports.id] }),
}));

export const householdRelations = relations(households, ({ many }) => ({ children: many(childProfiles) }));
export const childProfileRelations = relations(childProfiles, ({ one, many }) => ({
  household: one(households, { fields: [childProfiles.householdId], references: [households.id] }),
  entitlements: many(entitlements),
}));
export const entitlementRelations = relations(entitlements, ({ one }) => ({
  child: one(childProfiles, { fields: [entitlements.childProfileId], references: [childProfiles.id] }),
}));
