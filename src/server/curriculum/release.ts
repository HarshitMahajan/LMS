/**
 * The current curriculum, read synchronously. `release` always shows the release being served now, so read it when it is
 * needed and do not copy parts of it into module constants.
 */
import type { CurriculumRelease, Item } from "@/domain/curriculum";
import { MINI_LESSONS, SHORT_NAMES } from "./skills";
import { currentRelease, findItem, findSkill } from "./registry";

export const release: CurriculumRelease = {
  get id() { return currentRelease().release.id; },
  get title() { return currentRelease().release.title; },
  get publishedAt() { return currentRelease().release.publishedAt; },
  get framework() { return currentRelease().release.framework; },
  get skills() { return currentRelease().release.skills; },
  get items() { return currentRelease().release.items; },
  get misconceptionLabels() { return currentRelease().release.misconceptionLabels; },
};

/** Name the release of a session to get the version that session was built from. */
export const getSkill = (id: string, releaseId?: string | null) => findSkill(id, releaseId);
/** Also finds retired items and items of earlier releases this process has loaded. */
export const getItem = (id: string, releaseId?: string | null) => findItem(id, releaseId);
/** What may be served to new work. Retired items are left out. */
export const skillItems = (skillId: string, pool: Item["pool"]): Item[] => [...(currentRelease().pools.get(`${skillId}|${pool}`) ?? [])];

export const shortSkillName = (id: string) => getSkill(id)?.shortName ?? SHORT_NAMES[id] ?? getSkill(id)?.title;
export const miniLessonFor = (id: string) => getSkill(id)?.miniLesson ?? MINI_LESSONS[id] ?? getSkill(id)?.lesson.keyIdea ?? "";
