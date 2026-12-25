/** Statements that store a release across the curriculum tables. curriculum-read.ts reads one back. */
import { sql, type SQL } from "drizzle-orm";
import * as s from "@/db/schema";
import type { ReleaseContent, ReleaseRecord } from "../types";
import { upsert } from "./statements";

/** Far below the limit of 65,535 parameters even for the widest table. */
const ROWS_PER_STATEMENT = 500;
export const chunks = <T>(rows: T[]) => Array.from({ length: Math.ceil(rows.length / ROWS_PER_STATEMENT) }, (_, i) => rows.slice(i * ROWS_PER_STATEMENT, (i + 1) * ROWS_PER_STATEMENT));

const edition = (framework: string) => /\b(19|20)\d\d\b/.exec(framework)?.[0] ?? "1";
const frameworkId = (framework: string) => `ccssm-${edition(framework)}`;

/** A new release row. It stays a draft until its content is in place, because content of a published release is frozen. */
export function insertRelease(row: ReleaseRecord): SQL[] {
  const framework = frameworkId(row.framework);
  return [
    upsert(s.frameworkVersions, [{ id: framework, code: "CCSSM", name: row.framework, jurisdiction: "US", version: edition(row.framework) }], { skip: true }),
    upsert(s.curriculumReleases, [{
      id: row.id, title: row.title, frameworkVersionId: framework, status: row.status, publishedAt: row.publishedAt && new Date(row.publishedAt), publishedBy: row.publishedBy,
      baseReleaseId: row.baseReleaseId, note: row.note, validation: row.validation, retirements: row.retirements,
    }]),
  ];
}

export function updateRelease(row: ReleaseRecord, before: ReleaseRecord): SQL[] {
  const known = new Set(before.retirements.map((r) => r.itemId));
  const added = row.retirements.map((r) => r.itemId).filter((id) => !known.has(id));
  const publish = before.status === "draft"
    ? sql`, published_at = ${row.publishedAt}, published_by = ${row.publishedBy}, validation = ${JSON.stringify(row.validation)}` : sql``;
  return [
    sql`update curriculum_release set status = ${row.status}, retirements = ${JSON.stringify(row.retirements)}, updated_at = now()${publish} where id = ${row.id}`,
    ...(added.length ? [sql`update item_version set status = 'retired' where release_id = ${row.id} and item_key in (${sql.join(added.map((id) => sql`${id}`), sql`, `)})`] : []),
  ];
}

export function insertContent({ id: releaseId, framework: name, skills, items, misconceptionLabels }: ReleaseContent): SQL[] {
  const out: SQL[] = [];
  const add = (table: Parameters<typeof upsert>[0], rows: Record<string, unknown>[], skip = false) => {
    for (const part of chunks(rows)) out.push(upsert(table, part, { skip }));
  };
  const version = (key: string) => `${releaseId}:${key}`;
  const framework = frameworkId(name);
  const standard = (code: string) => `${framework}:${code}`;
  add(s.standards, [...new Set(skills.map((k) => k.standard))].map((code) => ({ id: standard(code), frameworkVersionId: framework, code, grade: Number(/\d+/.exec(code)?.[0] ?? 0) || null })), true);
  add(s.skills, skills.map((k) => ({ key: k.id })), true);
  add(s.skillVersions, skills.map((k) => ({
    id: version(k.id), releaseId, skillKey: k.id, position: k.order, strand: k.strand, title: k.title, objective: k.objective, grade: k.grade, lesson: k.lesson,
    shortName: k.shortName ?? null, miniLesson: k.miniLesson ?? null,
  })));
  add(s.skillStandards, skills.map((k) => ({ skillVersionId: version(k.id), standardId: standard(k.standard) })));
  add(s.prerequisiteEdges, skills.flatMap((k) => k.prerequisites.map((p) => ({ releaseId, skillVersionId: version(k.id), prerequisiteSkillVersionId: version(p), kind: "hard" }))));
  add(s.misconceptions, Object.entries(misconceptionLabels).map(([code, label]) => ({ releaseId, code, label })));
  add(s.itemFamilies, [...new Map(items.map((i) => [i.family, { id: i.family, skillKey: i.skillId }])).values()], true);
  add(s.itemVersions, items.map((i, index) => ({
    id: version(i.id), releaseId, skillVersionId: version(i.skillId), itemKey: i.id, familyId: i.family, pool: i.pool, form: i.form ?? null, band: i.band,
    sequence: index, responseType: i.responseType, prompt: i.prompt, choices: i.choices ?? null, status: "approved",
  })));
  add(s.itemAnswerKeys, items.map((i) => ({
    itemVersionId: version(i.id), answer: i.answer, explanation: i.explanation, misconceptions: i.misconceptions ?? {}, hints: i.hints, alternateExample: i.alternateExample ?? null,
  })));
  return out;
}
