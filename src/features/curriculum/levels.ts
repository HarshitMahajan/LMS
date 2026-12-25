/** Groups skills into prerequisite depth: level 0 needs nothing, each later level needs something before it. */
export function prerequisiteLevels<T extends { id: string; prerequisites: string[] }>(skills: T[]): T[][] {
  const byId = new Map(skills.map((s) => [s.id, s]));
  const depth = new Map<string, number>();
  const visit = (id: string, seen: Set<string>): number => {
    const known = depth.get(id);
    if (known !== undefined) return known;
    const skill = byId.get(id);
    if (!skill || seen.has(id)) return -1; // unknown reference or cycle: the release validator reports these
    seen.add(id);
    const d = 1 + Math.max(-1, ...skill.prerequisites.map((p) => visit(p, seen)));
    seen.delete(id);
    depth.set(id, d);
    return d;
  };
  const levels: T[][] = [];
  for (const s of skills) (levels[visit(s.id, new Set())] ??= []).push(s);
  return levels.filter(Boolean);
}
