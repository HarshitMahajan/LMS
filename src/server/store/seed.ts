/**
 * Synthetic demo data for one school, mid-pilot. Every name is invented. All timestamps are relative to `now`,
 * and the structure is deterministic, so the demo looks the same on any day it is started.
 */
import type { Role } from "@/domain/enums";
import { POLICY } from "@/domain/enums";
import { retentionWindow } from "@/domain/rules/assessment";
import { estimateBand, nextPlacementStep, type Observation } from "@/domain/rules/placement";
import { getItem, getSkill, release, skillItems } from "../curriculum/release";
import { SHORT_NAMES } from "../curriculum/skills";
import type { Seed } from "./memory";
import type {
  ActivityInterval, Assignment, AuditRecord, ClassRoom, Enrollment, FlagRecord, LearningEvent, MessageRecord, PlacementSnapshot,
  PresenceRecord, ResponseRecord, SessionRecord, SessionResult, SkillState, UserRecord,
} from "./types";

export const DEMO_SCHOOL_ID = "sch-cedar";
const SCHOOL = DEMO_SCHOOL_ID;
const CLASS_6 = "cls-math6";
const CLASS_7 = "cls-math7";
const TEACHER = "usr-teacher";
const TEACHER_2 = "usr-teacher-2";
const MINUTE = 60_000;
const DAY = 86_400_000;

export function buildSeed(now: Date): Seed {
  const at = (daysAgo: number, minutesAgo = 0) => new Date(now.getTime() - daysAgo * DAY - minutesAgo * MINUTE).toISOString();
  let serial = 0;
  const id = (prefix: string) => `${prefix}-seed-${++serial}`;

  const users: UserRecord[] = [];
  const enrollments: Enrollment[] = [];
  const assignments: Assignment[] = [];
  const sessions: SessionRecord[] = [];
  const responses: ResponseRecord[] = [];
  const skillStates = new Map<string, SkillState>();
  const placements: PlacementSnapshot[] = [];
  const events: LearningEvent[] = [];
  const messages: MessageRecord[] = [];
  const flags: FlagRecord[] = [];
  const presence: PresenceRecord[] = [];
  const activity: ActivityInterval[] = [];
  const audit: AuditRecord[] = [];

  const classOf = (studentId: string) => enrollments.find((e) => e.studentId === studentId)!.classId;
  const teacherOf = (classId: string) => (classId === CLASS_6 ? TEACHER : TEACHER_2);

  function staff(userId: string, name: string, role: Role, email: string) {
    users.push({ id: userId, schoolId: SCHOOL, name, role, email, grade: null, externalId: null, active: true, accommodations: [] });
  }
  function student(userId: string, name: string, externalId: string, classId: string, extra: Partial<UserRecord> = {}, endedDaysAgo?: number) {
    users.push({
      id: userId, schoolId: SCHOOL, name, role: "student", email: null, grade: classId === CLASS_6 ? 6 : 7, externalId,
      active: true, accommodations: [], ...extra,
    });
    enrollments.push({ id: `enr-${userId}`, classId, studentId: userId, startedAt: at(35), endedAt: endedDaysAgo === undefined ? null : at(endedDaysAgo) });
  }
  function event(studentId: string, type: string, label: string, detail: string, when: string) {
    events.push({ id: id("evt"), studentId, classId: classOf(studentId), at: when, type, label, detail });
  }
  function assign(studentId: string, type: Assignment["type"], skillId: string | null, daysAgo: number, status: Assignment["status"] = "open", dueDate: string | null = null) {
    const classId = classOf(studentId);
    const record: Assignment = {
      id: id("asg"), classId, studentId, type, skillId, dueDate, overrideReason: null, createdBy: teacherOf(classId), createdAt: at(daysAgo), status,
    };
    assignments.push(record);
    return record;
  }
  function session(studentId: string, input: Partial<SessionRecord> & Pick<SessionRecord, "kind" | "phase">, daysAgo: number): SessionRecord {
    const record: SessionRecord = {
      id: `ses-${studentId.replace("stu-", "")}-${sessions.filter((s) => s.studentId === studentId).length + 1}`,
      studentId, classId: classOf(studentId), assignmentId: null, skillId: null, goalSkillId: null, routeReason: null,
      queuedPrerequisite: false, itemIds: [], form: null, index: 0, tries: 0, practiceTotal: 5, answers: {}, unsure: [], observations: [],
      total: 0, revision: 1, requests: {}, hintsServed: {}, result: null, closed: false, nextSessionId: null, releaseId: release.id,
      policyVersion: POLICY.version, accommodations: users.find((u) => u.id === studentId)!.accommodations,
      createdAt: at(daysAgo), updatedAt: at(daysAgo), ...input,
    };
    sessions.push(record);
    return record;
  }
  function response(s: SessionRecord, itemId: string, answer: string, correct: boolean, when: string, misconception: string | null = null) {
    const item = getItem(itemId)!;
    responses.push({
      id: id("res"), sessionId: s.id, studentId: s.studentId, classId: s.classId, skillId: item.skillId, itemId, family: item.family,
      phase: s.phase, answer, correct, unsure: false, misconception, at: when,
    });
  }
  const wrongAnswer = (itemId: string) => {
    const item = getItem(itemId)!;
    const mapped = Object.keys(item.misconceptions ?? {})[0];
    return { answer: mapped ?? "1", code: mapped ? item.misconceptions![mapped] : null };
  };

  function placement(studentId: string, evidence: Record<string, [correct: number, total: number]>, daysAgo: number) {
    const assignment = assign(studentId, "placement", null, daysAgo + 1, "done");
    const observations: Observation[] = Object.entries(evidence).flatMap(([skillId, [correct, total]]) =>
      skillItems(skillId, "placement").slice(0, total).map((item, i) => ({
        itemId: item.id, family: item.family, skillId, strand: getSkill(skillId)!.strand, band: item.band, correct: i < correct, unsure: false,
      })));
    const estimates = ["fractions", "ratios", "proportions"].map((strand) => estimateBand(strand, observations.filter((o) => o.strand === strand)));
    placements.push({ id: studentId, studentId, at: at(daysAgo), observations, estimates });
    const result: SessionResult = {
      score: observations.filter((o) => o.correct).length, total: observations.length, outcome: "placed", headline: "Your starting point is ready",
      detail: "Your teacher can see where to start.", policyVersion: POLICY.version, submittedAt: at(daysAgo), review: [],
    };
    const s = session(studentId, { kind: "placement", phase: "result", assignmentId: assignment.id, observations, total: observations.length, result, closed: true }, daysAgo);
    for (const o of observations) response(s, o.itemId, o.correct ? getItem(o.itemId)!.answer : wrongAnswer(o.itemId).answer, o.correct, at(daysAgo));
    event(studentId, "placement_completed", "Finished placement",
      estimates.map((e) => `${e.strand}: ${e.band ? `band ${e.band}` : "uncertain"} (${e.confidence} confidence, ${e.observations} questions)`).join("; "), at(daysAgo));
  }

  /** A submitted five-question check with `score` correct, as a closed receipt. */
  function check(studentId: string, skillId: string, form: "A" | "B" | "C", score: number, daysAgo: number) {
    const items = skillItems(skillId, "check").filter((i) => i.form === form);
    const answers = Object.fromEntries(items.map((item, i) => [item.id, i < score ? item.answer : wrongAnswer(item.id).answer]));
    const passed = score >= POLICY.checkPass;
    const tally = `${score} of ${items.length} correct`;
    const result: SessionResult = {
      score, total: items.length, outcome: passed ? "validated" : score === 3 ? "continue_practice" : "needs_support",
      headline: passed ? "Validated on your own" : "Almost there",
      detail: passed ? `${tally}. ${getSkill(skillId)!.title} is validated.` : `${tally}. A short review comes next, then a new check with different questions.`,
      policyVersion: POLICY.version, submittedAt: at(daysAgo),
      review: items.map((item, i) => ({
        itemId: item.id, prompt: item.prompt, correct: i < score, explanation: item.explanation,
        yourAnswer: item.choices?.find((c) => c.id === answers[item.id])?.label ?? answers[item.id],
      })),
    };
    const s = session(studentId, {
      kind: "skill", phase: "result", skillId, goalSkillId: skillId, itemIds: items.map((i) => i.id), form, answers, total: items.length, result, closed: true,
    }, daysAgo);
    items.forEach((item, i) => response({ ...s, phase: "check" }, item.id, answers[item.id], i < score, at(daysAgo)));
    event(studentId, "check_submitted", `Submitted check: ${getSkill(skillId)!.title}`, `Form ${form}, ${tally}, policy ${POLICY.version}.`, at(daysAgo));
    return s;
  }

  function validated(studentId: string, skillId: string, daysAgo: number, retainedDaysAgo?: number) {
    check(studentId, skillId, "A", 5, daysAgo);
    const skill = getSkill(skillId)!;
    event(studentId, "mastery_validated", `Validated: ${skill.title}`, `${skill.standard}, form A, 5 of 5 correct.`, at(daysAgo));
    const window = retentionWindow(new Date(at(daysAgo)));
    const state: SkillState = {
      id: `${studentId}:${skillId}`, studentId, skillId, status: retainedDaysAgo === undefined ? "validated" : "retained",
      validatedAt: at(daysAgo), retentionDueAt: window.dueAt.toISOString(), retentionClosesAt: window.closesAt.toISOString(),
      retainedAt: retainedDaysAgo === undefined ? null : at(retainedDaysAgo), lastScore: retainedDaysAgo === undefined ? "5/5" : "3/3", failedChecks: 0,
    };
    skillStates.set(state.id, state);
    if (retainedDaysAgo === undefined) return;
    const items = skillItems(skillId, "retention");
    const answers = Object.fromEntries(items.map((i) => [i.id, i.answer]));
    const s = session(studentId, {
      kind: "retention", phase: "result", skillId, goalSkillId: skillId, itemIds: items.map((i) => i.id), answers, total: items.length, closed: true,
      result: {
        score: 3, total: 3, outcome: "retained", headline: "You still have it", detail: "3 of 3 correct. This skill is marked as retained.",
        policyVersion: POLICY.version, submittedAt: at(retainedDaysAgo),
        review: items.map((i) => ({ itemId: i.id, prompt: i.prompt, correct: true, explanation: i.explanation, yourAnswer: i.choices?.find((c) => c.id === i.answer)?.label ?? i.answer })),
      },
    }, retainedDaysAgo);
    for (const item of items) response({ ...s, phase: "retention" }, item.id, item.answer, true, at(retainedDaysAgo));
    event(studentId, "retention_checked", `Follow-up on ${skill.title}`, "3 of 3 correct. Retained.", at(retainedDaysAgo));
  }

  function lesson(studentId: string, skillId: string, goalId: string, assignmentId: string, input: Partial<SessionRecord> = {}) {
    const queued = skillId !== goalId;
    const count = input.practiceTotal ?? 5;
    const stateKey = `${studentId}:${skillId}`;
    if (!skillStates.has(stateKey)) {
      skillStates.set(stateKey, {
        id: stateKey, studentId, skillId, status: "in_progress", validatedAt: null, retentionDueAt: null, retentionClosesAt: null,
        retainedAt: null, lastScore: null, failedChecks: 0,
      });
    }
    const reason = queued ? `Build ${SHORT_NAMES[skillId]} before starting ${SHORT_NAMES[goalId]}.` : `The teacher set ${SHORT_NAMES[goalId]} as the goal.`;
    event(studentId, "path_decided", `Next skill: ${getSkill(skillId)!.title}`, `${reason} Release ${release.id}, policy ${POLICY.version}.`, at(1));
    return session(studentId, {
      kind: "skill", phase: "practice", skillId, goalSkillId: goalId, assignmentId, routeReason: reason, queuedPrerequisite: queued,
      itemIds: skillItems(skillId, "practice").slice(0, count).map((i) => i.id), practiceTotal: count, total: count, ...input,
    }, 0);
  }

  /** Marks the first `index` guided items as answered correctly. */
  function practised(s: SessionRecord, index: number, minutesAgo: number) {
    s.index = index;
    s.itemIds.slice(0, index).forEach((itemId, i) => {
      s.answers[itemId] = getItem(itemId)!.answer;
      response(s, itemId, getItem(itemId)!.answer, true, at(0, minutesAgo + index - i));
    });
    s.revision = index + 2;
  }

  const live = (studentId: string, simulated: PresenceRecord["simulated"], seenMinutesAgo: number, activeMinutesAgo: number) =>
    presence.push({ id: studentId, simulated, pings: false, lastSeenAt: at(0, seenMinutesAgo), lastActivityAt: at(0, activeMinutesAgo) });

  const bank = release.items.filter((i) => i.pool === "placement").map((i) => ({ ...i, strand: getSkill(i.skillId)!.strand }));
  const firstPlacementItem = nextPlacementStep(bank, [], 6).item!.id;

  /* ---------- people ---------- */
  student("stu-keira", "Keira Sims", "S1001", CLASS_6);
  student("stu-sam", "Sam Delgado", "S1002", CLASS_6, { accommodations: ["Extra time on checks"] });
  student("stu-ana", "Ana Torres", "S1003", CLASS_6);
  student("stu-ben", "Ben Kowalski", "S1004", CLASS_6);
  student("stu-chloe", "Chloe Nguyen", "S1005", CLASS_6, { accommodations: ["Read prompts aloud"] });
  student("stu-devon", "Devon Price", "S1006", CLASS_6);
  student("stu-elena", "Elena Petrova", "S1007", CLASS_6);
  student("stu-farid", "Farid Haddad", "S1008", CLASS_6);
  student("stu-grace", "Grace Lin", "S1009", CLASS_6);
  student("stu-hugo", "Hugo Marsh", "S1010", CLASS_6);
  student("stu-lena", "Lena Ortiz", "S1011", CLASS_6, { active: false }, 4);
  student("stu-ivy", "Ivy Chen", "S2001", CLASS_7);
  student("stu-jonah", "Jonah Reed", "S2002", CLASS_7);
  student("stu-kofi", "Kofi Mensah", "S2003", CLASS_7);
  staff(TEACHER, "Dana Whitfield", "teacher", "dana.whitfield@cedarridge.example");
  staff(TEACHER_2, "Luis Ortega", "teacher", "luis.ortega@cedarridge.example");
  staff("usr-admin", "Priya Raman", "school_admin", "priya.raman@cedarridge.example");
  staff("usr-curriculum", "Marcus Bell", "curriculum", "marcus.bell@keystone.example");
  staff("usr-curriculum-2", "Ines Duarte", "curriculum", "ines.duarte@keystone.example");
  staff("usr-safety", "Joanne Okafor", "safety", "joanne.okafor@cedarridge.example");

  const classes: ClassRoom[] = [
    { id: CLASS_6, schoolId: SCHOOL, name: "Math 6 Intervention", grade: 6, period: "Period 3", teacherIds: [TEACHER], version: 1, joinCode: "CEDAR6", archivedAt: null },
    { id: CLASS_7, schoolId: SCHOOL, name: "Math 7 Lab", grade: 7, period: "Period 5", teacherIds: [TEACHER_2], version: 1, joinCode: "CEDAR7", archivedAt: null },
  ];
  const due = at(-10).slice(0, 10);

  /* ---------- Keira: placement still to do, class goal is unit rates ---------- */
  const keiraPlacement = assign("stu-keira", "placement", null, 1);
  assign("stu-keira", "skill", "unit-rate", 1, "open", due);
  session("stu-keira", { kind: "placement", phase: "placement", assignmentId: keiraPlacement.id, itemIds: [firstPlacementItem], total: 12 }, 1);

  /* ---------- Sam: 3 of 5 yesterday, corrective next ---------- */
  placement("stu-sam", { "ratio-describe": [2, 2], "ratio-scale": [2, 2], "unit-rate": [0, 2], "frac-compare": [2, 3] }, 20);
  const samGoal = assign("stu-sam", "skill", "unit-rate", 19, "open", due);
  validated("stu-sam", "ratio-describe", 16, 8);
  validated("stu-sam", "ratio-scale", 12, 4);
  const samCheck = check("stu-sam", "unit-rate", "A", 3, 1);
  samCheck.assignmentId = samGoal.id;
  const samNext = lesson("stu-sam", "unit-rate", "unit-rate", samGoal.id, { phase: "corrective", practiceTotal: 3 });
  samNext.itemIds = skillItems("unit-rate", "practice").slice(5, 8).map((i) => i.id);
  samCheck.nextSessionId = samNext.id;
  skillStates.set("stu-sam:unit-rate", { ...skillStates.get("stu-sam:unit-rate")!, lastScore: "3/5", failedChecks: 1 });

  /* ---------- Ana: working in guided practice ---------- */
  placement("stu-ana", { "ratio-describe": [2, 2], "ratio-scale": [0, 2], "frac-compare": [2, 3] }, 15);
  const anaGoal = assign("stu-ana", "skill", "unit-rate", 14);
  validated("stu-ana", "ratio-describe", 6);
  const ana = lesson("stu-ana", "ratio-scale", "unit-rate", anaGoal.id);
  practised(ana, 2, 1);
  response(ana, ana.itemIds[0], "9", false, at(3), "added-same-amount");
  live("stu-ana", "working", 0, 0);

  /* ---------- Ben: idle ---------- */
  placement("stu-ben", { "ratio-describe": [2, 2], "ratio-scale": [2, 2], "unit-rate": [1, 3] }, 22);
  const benGoal = assign("stu-ben", "skill", "unit-rate", 21);
  validated("stu-ben", "ratio-describe", 18, 9);
  validated("stu-ben", "ratio-scale", 5);
  practised(lesson("stu-ben", "unit-rate", "unit-rate", benGoal.id), 1, 5);
  live("stu-ben", "idle", 0, 4);

  /* ---------- Chloe: three errors in a row, open flag ---------- */
  placement("stu-chloe", { "ratio-describe": [2, 2], "ratio-scale": [0, 3], "frac-compare": [1, 3] }, 12);
  const chloeGoal = assign("stu-chloe", "skill", "unit-rate", 11);
  validated("stu-chloe", "ratio-describe", 5);
  const chloe = lesson("stu-chloe", "ratio-scale", "unit-rate", chloeGoal.id);
  practised(chloe, 1, 6);
  const missed = chloe.itemIds[1];
  [3, 2, 1].forEach((minutes) => response(chloe, missed, wrongAnswer(missed).answer, false, at(0, minutes), wrongAnswer(missed).code));
  Object.assign(chloe, { index: 2, answers: { ...chloe.answers, [missed]: wrongAnswer(missed).answer }, revision: 6 });
  messages.push(
    { id: id("msg"), sessionId: chloe.id, studentId: "stu-chloe", itemId: missed, role: "student", text: "Can I have a hint?", at: at(0, 3), source: null, restricted: false, requestId: "seed-chloe-hint" },
    { id: id("msg"), sessionId: chloe.id, studentId: "stu-chloe", itemId: missed, role: "tutor", text: getItem(missed)!.hints[0], at: at(0, 3), source: "authored", restricted: false, requestId: "seed-chloe-hint" },
  );
  chloe.hintsServed = { [missed]: 1 };
  flags.push({
    id: "flg-chloe-struggle", studentId: "stu-chloe", classId: CLASS_6, assignmentId: chloeGoal.id, type: "struggle", status: "open", title: "Needs help",
    reason: `3 consecutive practice errors on ${getSkill("ratio-scale")!.title}. Latest mistake: ${release.misconceptionLabels[wrongAnswer(missed).code!]}.`,
    openedAt: at(0, 1), lastSignalAt: at(0, 1), skillId: "ratio-scale", note: null, resolvedAt: null,
  });
  event("stu-chloe", "flag_opened", "Needs help", "3 consecutive practice errors.", at(0, 1));
  live("stu-chloe", "working", 0, 1);

  /* ---------- Devon: offline part way through a check ---------- */
  placement("stu-devon", { "ratio-describe": [1, 3], "ratio-scale": [0, 2], "frac-compare": [1, 2] }, 9);
  const devonGoal = assign("stu-devon", "skill", "unit-rate", 8);
  const devonItems = skillItems("ratio-describe", "check").filter((i) => i.form === "B");
  const devon = lesson("stu-devon", "ratio-describe", "unit-rate", devonGoal.id, { phase: "check", form: "B", index: 5 });
  Object.assign(devon, { itemIds: devonItems.map((i) => i.id), total: 5, revision: 9, answers: { [devonItems[0].id]: devonItems[0].answer, [devonItems[1].id]: devonItems[1].answer } });
  for (const item of devonItems.slice(0, 2)) response(devon, item.id, item.answer, true, at(0, 7));
  live("stu-devon", "offline", 6, 7);

  /* ---------- Elena: follow-up due ---------- */
  placement("stu-elena", { "ratio-describe": [2, 2], "ratio-scale": [2, 2], "unit-rate": [1, 2] }, 28);
  assign("stu-elena", "skill", "unit-rate", 27, "done");
  validated("stu-elena", "ratio-describe", 24, 15);
  validated("stu-elena", "ratio-scale", 19, 11);
  validated("stu-elena", "unit-rate", 9);

  /* ---------- Farid: ahead, working on proportional tables ---------- */
  placement("stu-farid", { "ratio-describe": [2, 2], "ratio-scale": [2, 2], "unit-rate": [2, 2], "proportional-table": [1, 3] }, 27);
  const faridGoal = assign("stu-farid", "skill", "proportional-table", 10);
  validated("stu-farid", "ratio-describe", 25, 17);
  validated("stu-farid", "ratio-scale", 21, 13);
  validated("stu-farid", "unit-rate", 14, 6);
  practised(lesson("stu-farid", "proportional-table", "proportional-table", faridGoal.id), 3, 2);
  live("stu-farid", "working", 0, 0);

  /* ---------- Grace: queued lesson, not started today ---------- */
  placement("stu-grace", { "ratio-describe": [2, 2], "ratio-scale": [0, 2], "frac-compare": [3, 3] }, 6);
  const graceGoal = assign("stu-grace", "skill", "unit-rate", 5);
  const grace = lesson("stu-grace", "ratio-scale", "unit-rate", graceGoal.id, { phase: "instruction" });
  const graceItem = skillItems("ratio-scale", "placement")[0];
  response({ ...grace, phase: "placement" }, graceItem.id, wrongAnswer(graceItem.id).answer, false, at(6), "added-same-amount");

  /* ---------- Hugo: rostered but has not attended ---------- */
  const hugoPlacement = assign("stu-hugo", "placement", null, 12);
  assign("stu-hugo", "skill", "unit-rate", 12);
  session("stu-hugo", { kind: "placement", phase: "placement", assignmentId: hugoPlacement.id, itemIds: [firstPlacementItem], total: 12 }, 12);

  /* ---------- second class ---------- */
  placement("stu-ivy", { "unit-rate": [2, 2], "proportional-table": [1, 2] }, 18);
  const ivyGoal = assign("stu-ivy", "skill", "proportional-table", 17);
  validated("stu-ivy", "ratio-describe", 16, 8);
  validated("stu-ivy", "ratio-scale", 14, 6);
  validated("stu-ivy", "unit-rate", 3);
  practised(lesson("stu-ivy", "proportional-table", "proportional-table", ivyGoal.id), 2, 2);
  live("stu-ivy", "working", 0, 0);

  placement("stu-jonah", { "ratio-describe": [2, 2], "ratio-scale": [2, 2], "unit-rate": [0, 2] }, 17);
  const jonahGoal = assign("stu-jonah", "skill", "unit-rate", 16);
  validated("stu-jonah", "ratio-describe", 13, 5);
  validated("stu-jonah", "ratio-scale", 11, 3);
  check("stu-jonah", "unit-rate", "A", 2, 4);
  check("stu-jonah", "unit-rate", "B", 3, 2);
  lesson("stu-jonah", "unit-rate", "unit-rate", jonahGoal.id, { phase: "corrective", practiceTotal: 3 });
  skillStates.set("stu-jonah:unit-rate", { ...skillStates.get("stu-jonah:unit-rate")!, lastScore: "3/5", failedChecks: 2 });
  flags.push({
    id: "flg-jonah-checks", studentId: "stu-jonah", classId: CLASS_7, assignmentId: jonahGoal.id, type: "repeated_check_failure", status: "open",
    title: "Independent check not passed twice", reason: "2 independent checks on Find a unit rate were not passed. Latest: 3 of 5 correct.",
    openedAt: at(2), lastSignalAt: at(2), skillId: "unit-rate", note: null, resolvedAt: null,
  });

  placement("stu-kofi", { "ratio-describe": [2, 2], "ratio-scale": [1, 3] }, 10);
  const kofiGoal = assign("stu-kofi", "skill", "unit-rate", 9);
  validated("stu-kofi", "ratio-describe", 4);
  lesson("stu-kofi", "ratio-scale", "unit-rate", kofiGoal.id, { phase: "instruction" });

  /* ---------- thirty days of attendance ---------- */
  const attendance: Record<string, number[]> = {
    "stu-sam": [1, 2, 4, 8, 12, 16, 20, 23], "stu-ana": [0, 1, 3, 6, 10, 15], "stu-ben": [0, 2, 5, 9, 14, 18, 22],
    "stu-chloe": [0, 2, 5, 8, 12], "stu-devon": [0, 3, 9], "stu-elena": [3, 9, 11, 15, 19, 24, 28], "stu-farid": [0, 1, 6, 10, 13, 17, 21, 25, 27],
    "stu-grace": [2, 6], "stu-lena": [5, 8, 13, 20], "stu-ivy": [0, 3, 8, 14, 16, 18], "stu-jonah": [2, 4, 11, 13, 17], "stu-kofi": [1, 4, 10],
    "stu-keira": [],
  };
  for (const [studentId, days] of Object.entries(attendance)) {
    days.forEach((daysAgo, i) => {
      const minutes = 9 + ((daysAgo * 7 + i * 3 + studentId.length) % 10);
      // Today's sitting ends a moment ago; earlier ones sit around the same class hour.
      const endedMinutesAgo = daysAgo === 0 ? 1 : 40 + (i % 3) * 5;
      activity.push({ id: id("act"), studentId, classId: classOf(studentId), startAt: at(daysAgo, endedMinutesAgo + minutes), endAt: at(daysAgo, endedMinutesAgo) });
      if (daysAgo === 0) return;
      const pool = skillItems("ratio-describe", "practice");
      for (let n = 0; n < 3 + (daysAgo % 4); n++) {
        const item = pool[(n + daysAgo) % pool.length];
        responses.push({
          id: id("res"), sessionId: `history-${studentId}-${daysAgo}`, studentId, classId: classOf(studentId), skillId: item.skillId,
          itemId: item.id, family: item.family, phase: "practice", answer: item.answer, correct: true, unsure: false, misconception: null,
          at: at(daysAgo, endedMinutesAgo + n),
        });
      }
    });
  }

  /* ---------- safety, data requests, audit ---------- */
  const log = (when: string, actorId: string | null, action: string, target: string, targetUserId: string | null = null) =>
    audit.push({ id: id("aud"), schoolId: SCHOOL, at: when, actorId, action, target, targetUserId });
  log(at(35), "usr-admin", "roster.imported", "Math 6 Intervention: 11 created, 0 updated, 0 deactivated");
  log(at(35), "usr-admin", "roster.imported", "Math 7 Lab: 3 created, 0 updated, 0 deactivated");
  log(at(21), TEACHER, "assignment.created", "Find a unit rate for 2 student(s) in Math 6 Intervention");
  log(at(8), TEACHER, "report.exported", "Math 6 Intervention, previous week");
  log(at(4), "usr-admin", "user.deactivated", "student account", "stu-lena");
  log(at(3), "usr-admin", "data_request.completed", "correction request dr-seed-kofi", "stu-kofi");
  log(at(1), "usr-admin", "data_request.created", "access request dr-seed-ivy", "stu-ivy");
  log(at(1), TEACHER, "assignment.created", "Placement check for 1 student(s) in Math 6 Intervention");
  log(at(0, 90), null, "safety.case_opened", "Safety case case-seed-jonah");

  return {
    schools: [{ id: SCHOOL, name: "Cedar Ridge Middle School", timeZone: "America/Chicago" }],
    classes, users, enrollments, assignments, sessions, responses, skillStates: [...skillStates.values()], placements, events, messages, flags,
    presence, activity, audit,
    streaks: [{ id: "stu-chloe", count: 3, requestIds: [] }],
    safetyCases: [{
      id: "case-seed-jonah", schoolId: SCHOOL, category: "self_harm", studentId: "stu-jonah",
      excerpt: "I keep failing this and I want to hurt myself", openedAt: at(0, 90), deliveredAt: null,
      acknowledgedAt: null, acknowledgedBy: null, disposition: null,
    }],
    deliveries: [{
      id: "dlv-seed-jonah", schoolId: SCHOOL, safetyCaseId: "case-seed-jonah", contactId: null, channel: "in_app", template: "safety_case_review",
      status: "sent", dedupeKey: "safety:case-seed-jonah:in_app", attemptCount: 0, nextAttemptAt: null, sentAt: at(0, 90), lastError: null, createdAt: at(0, 90),
    }],
    dataRequests: [
      { id: "dr-seed-ivy", schoolId: SCHOOL, type: "access", status: "received", studentId: "stu-ivy", requestedBy: "Mei Chen (parent)", createdAt: at(1), completedAt: null, receipt: null },
      { id: "dr-seed-kofi", schoolId: SCHOOL, type: "correction", status: "completed", studentId: "stu-kofi", requestedBy: "Ama Mensah (parent)", createdAt: at(6), completedAt: at(3), receipt: "Receipt dr-seed-kofi: Correction confirmed against the school record." },
    ],
  };
}
