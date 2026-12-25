import { z } from "zod";
import * as C from "@/domain/contracts";

export const contracts = {
  me: C.meSchema, users: z.array(C.userSchema), classes: z.array(C.classSummarySchema), classDetail: C.classDetailSchema,
  learner: C.learnerDetailSchema, groups: z.array(C.groupSchema), overview: C.adminOverviewSchema, curriculum: C.curriculumSchema,
  curriculumSkill: C.curriculumSkillSchema, cases: z.array(C.safetyCaseSchema), progress: C.progressSchema, today: C.todaySchema,
  session: C.sessionSchema, preview: C.rosterPreviewSchema, practiceIndex: C.practiceIndexSchema, practiceSet: C.practiceSetSchema,
};
