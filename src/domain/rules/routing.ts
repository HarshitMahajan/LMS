/** Prerequisite routing: send a learner to the earliest unmet blocking skill on the way to the goal. */
export interface GraphSkill { id: string; order: number; prerequisites: string[] }
export interface ProbeEvidence { skillId: string; correct: boolean }

/** All hard prerequisites of a skill, direct and indirect, in curriculum order. */
export function prerequisiteClosure(goalId: string, skills: GraphSkill[]): GraphSkill[] {
  const byId = new Map(skills.map((s) => [s.id, s]));
  const found = new Set<string>();
  const stack = [...(byId.get(goalId)?.prerequisites ?? [])];
  while (stack.length) {
    const id = stack.pop()!;
    if (found.has(id)) continue;
    found.add(id);
    stack.push(...(byId.get(id)?.prerequisites ?? []));
  }
  return skills.filter((s) => found.has(s.id)).sort((a, b) => a.order - b.order);
}

/**
 * A positive probe (at least one correct and more correct than missed) lets this path skip the lesson.
 * It never changes mastery status.
 */
export function probePositive(skillId: string, evidence: ProbeEvidence[]): boolean {
  const mine = evidence.filter((e) => e.skillId === skillId);
  const right = mine.filter((e) => e.correct).length;
  return right > 0 && right > mine.length - right;
}

/** "weak" means no evidence, or evidence that points both ways: too little to decide on a lesson. */
export function evidenceFor(skillId: string, evidence: ProbeEvidence[]): "positive" | "negative" | "weak" {
  if (probePositive(skillId, evidence)) return "positive";
  const mine = evidence.filter((e) => e.skillId === skillId);
  return mine.length && mine.filter((e) => e.correct).length * 2 < mine.length ? "negative" : "weak";
}

/** Unvalidated prerequisites of a goal in curriculum order: what a probe may ask about. */
export const openPrerequisites = (goalId: string, skills: GraphSkill[], validated: ReadonlySet<string>) =>
  prerequisiteClosure(goalId, skills).filter((s) => !validated.has(s.id)).map((s) => s.id);

/**
 * What to revisit after repeated unsuccessful checks: the nearest direct prerequisite that was never validated,
 * otherwise the nearest direct prerequisite. Null when the skill has none.
 */
export function suggestPrerequisite(skillId: string, skills: GraphSkill[], validated: ReadonlySet<string>): string | null {
  const direct = skills.find((s) => s.id === skillId)?.prerequisites ?? [];
  const near = skills.filter((s) => direct.includes(s.id)).sort((a, b) => b.order - a.order);
  return (near.find((s) => !validated.has(s.id)) ?? near[0])?.id ?? null;
}

export interface Route {
  skillId: string;
  queuedPrerequisite: boolean;
  /** Prerequisites skipped on probe evidence, without being validated. */
  skippedByProbe: string[];
}

export function routeToGoal(goalId: string, skills: GraphSkill[], validated: ReadonlySet<string>, evidence: ProbeEvidence[]): Route {
  const skippedByProbe: string[] = [];
  for (const skill of prerequisiteClosure(goalId, skills)) {
    if (validated.has(skill.id)) continue;
    if (probePositive(skill.id, evidence)) {
      skippedByProbe.push(skill.id);
      continue;
    }
    return { skillId: skill.id, queuedPrerequisite: true, skippedByProbe };
  }
  return { skillId: goalId, queuedPrerequisite: false, skippedByProbe };
}
