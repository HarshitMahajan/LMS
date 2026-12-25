/** Anonymous practice sets of the current release, one per skill, addressed by skill id. */
import { getItem, release, skillItems } from "./release";

export const publicSets = () => release.skills.map((skill) => ({ slug: skill.id, skill, items: skillItems(skill.id, "public") })).filter((set) => set.items.length > 0);
export const publicSet = (slug: string) => publicSets().find((s) => s.slug === slug);

/** Someone may still have a question open that a new release replaced. */
export function publicItem(slug: string, itemId: string) {
  const item = getItem(itemId);
  return item?.pool === "public" && item.skillId === slug ? item : undefined;
}
