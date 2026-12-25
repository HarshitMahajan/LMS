/** The SQL that reads a release back whole. Apart from the writing side, which needs tables.ts, which needs this. */
import { sql } from "drizzle-orm";
import type { Item, Skill } from "@/domain/curriculum";

const RELEASE = sql.raw('"curriculum_release"."id"');

export const FRAMEWORK_NAME = sql`(select f.name from framework_version f where f.id = "curriculum_release"."framework_version_id")`;

/** Prerequisites have no order of their own, so they come back in teaching order. */
export const SKILLS_JSON = sql`coalesce((select jsonb_agg(jsonb_build_object(
    'id', v.skill_key, 'order', v.position, 'strand', v.strand, 'title', v.title, 'objective', v.objective, 'grade', v.grade, 'lesson', v.lesson,
    'shortName', v.short_name, 'miniLesson', v.mini_lesson,
    'standard', (select t.code from skill_standard m join standard t on t.id = m.standard_id where m.skill_version_id = v.id limit 1),
    'prerequisites', coalesce((select jsonb_agg(p.skill_key order by p.position) from prerequisite_edge e join skill_version p on p.id = e.prerequisite_skill_version_id where e.skill_version_id = v.id), '[]'::jsonb)
  ) order by v.position) from skill_version v where v.release_id = ${RELEASE}), '[]'::jsonb)`;

export const ITEMS_JSON = sql`coalesce((select jsonb_agg(jsonb_build_object(
    'id', v.item_key, 'skillId', k.skill_key, 'pool', v.pool, 'family', v.family_id, 'form', v.form, 'band', v.band, 'prompt', v.prompt,
    'responseType', v.response_type, 'choices', v.choices, 'answer', a.answer, 'explanation', a.explanation, 'misconceptions', a.misconceptions,
    'hints', a.hints, 'alternateExample', a.alternate_example
  ) order by v.sequence) from item_version v join skill_version k on k.id = v.skill_version_id join item_answer_key a on a.item_version_id = v.id
  where v.release_id = ${RELEASE}), '[]'::jsonb)`;

export const LABELS_JSON = sql`coalesce((select jsonb_object_agg(m.code, m.label) from misconception m where m.release_id = ${RELEASE}), '{}'::jsonb)`;

const present = <T extends object>(row: T) => Object.fromEntries(Object.entries(row).filter(([, value]) => value !== null)) as T;
export const readSkills = (rows: Skill[]) => rows.map(present);
export const readItems = (rows: Item[]) => rows.map(present);
