/** Writing content and demo data. Everything here runs as the owner role, outside any school's scope. */
import { sql } from "drizzle-orm";
import * as s from "@/db/schema";
import type { CurriculumRelease } from "@/domain/curriculum";
import { validateRelease } from "@/domain/rules/publish";
import { sameRelease } from "../../curriculum/compare";
import type { Seed } from "../memory";
import type { ReleaseRecord } from "../types";
import { chunks } from "./curriculum";
import { upsert } from "./statements";
import { SPECS, TABLE_NAMES, storable, type TableSpec } from "./tables";
import type { Unit } from "./unit";

/* ---------- demo school ---------- */

/** The school this database was seeded with as a demo, or null. Only that school may ever be reset. */
export async function demoSchool(unit: Unit): Promise<string | null> {
  const [row] = await unit.send(sql`select value ->> 'schoolId' from system_setting where key = 'demo_school'`);
  return (row?.[0] as string | undefined) ?? null;
}

export function markDemo(unit: Unit, schoolId: string) {
  unit.wrote = true;
  void unit.send(upsert(s.systemSettings, [{ key: "demo_school", value: { schoolId, seededAt: new Date().toISOString() } }], { target: [s.systemSettings.key] }));
}

/** Inserts a seed into a database that does not hold these rows yet. */
export function writeSeed(unit: Unit, seed: Seed) {
  unit.wrote = true;
  const schools = seed.schools ?? [];
  for (const school of schools) for (const statement of SPECS.schools.put(school, { school: null }, undefined)) void unit.send(statement);
  for (const name of TABLE_NAMES) {
    const rows = storable((seed[name] ?? []) as { id: string }[]);
    if (!rows.length || name === "schools") continue;
    const spec = SPECS[name] as unknown as TableSpec;
    const context = { school: schools.length === 1 ? schools[0].id : null };
    if (spec.insert) for (const part of chunks(rows)) void unit.send(spec.insert(part, context));
    else for (const row of rows) for (const statement of spec.put(row, context, undefined)) void unit.send(statement);
  }
}

/** Removes one school's records. People in `keep` stay as bare accounts, so whoever is signed in stays signed in. */
export function clearDemoSchool(unit: Unit, schoolId: string, keep: string[]) {
  unit.wrote = true;
  const kept = sql.join(keep.map((id) => sql`${id}`), sql`, `);
  void unit.send(sql`select set_config('app.audit_purge', 'on', true)`);
  // Safety cases first: they hold on to the learner on purpose.
  for (const table of ["safety_case", "notification_delivery", "safety_contact", "outbox_event", "audit_event", "data_request", "roster_import", "idempotency_key", "access_authorization", "export_job", "curriculum_draft", "membership", "assignment", "classroom"]) {
    void unit.send(sql`delete from ${sql.identifier(table)} where school_id = ${schoolId}`);
  }
  void unit.send(sql`delete from credential where user_id in (${kept})`);
  void unit.send(sql`delete from account_token where user_id in (${kept})`);
  void unit.send(sql`delete from app_user where id not in (${kept}) and organization_id = (select organization_id from school where id = ${schoolId})
    and not exists (select 1 from membership where user_id = app_user.id)`);
}

/** Removes a synthetic school and everyone in it, for tests and the load test. Real schools go through data requests. */
export async function removeSchool(unit: Unit, schoolId: string) {
  const [row] = await unit.send(sql`select organization_id from school where id = ${schoolId}`);
  if (!row) return;
  clearDemoSchool(unit, schoolId, ["nobody"]);
  void unit.send(sql`delete from school where id = ${schoolId}`);
  void unit.send(sql`delete from organization where id = ${row[0] as string}`);
}

/* ---------- curriculum ---------- */

export interface PublishResult {
  published: boolean; skills: number; items: number;
  /** The stored release with this id holds different content. */
  differs: boolean;
  /** School staff have published since. Their release stays current and the shipped one was not stored. */
  held?: string;
}

/** Stores a release that ships with the app and makes it current, unless its id is already there: a published release never changes. */
export async function publishRelease(unit: Unit, release: CurriculumRelease): Promise<PublishResult> {
  const db = unit.database();
  const [stored, content, head] = await Promise.all([db.releases.get(release.id), db.releaseContents.get(release.id), db.curriculumHead.get("current")]);
  const size = { skills: release.skills.length, items: release.items.length };
  if (stored && content) {
    return { published: false, skills: content.skills.length, items: content.items.length, differs: !sameRelease(content, release) };
  }
  const serving = head && (await db.releases.get(head.releaseId));
  if (serving?.baseReleaseId) return { published: false, ...size, differs: false, held: serving.id };

  const validation = validateRelease(release);
  const problems = validation.filter((v) => !v.passed);
  if (problems.length) throw new Error(`Release ${release.id} is not ready to publish. ${problems.map((p) => `${p.check}: ${p.detail}`).join(". ")}`);
  const row: ReleaseRecord = {
    id: release.id, title: release.title, framework: release.framework, status: "draft", publishedAt: null, publishedBy: null, baseReleaseId: null, note: "", validation: [], retirements: [],
  };
  await db.releases.put(row);
  await db.releaseContents.put({ id: release.id, framework: release.framework, skills: release.skills, items: release.items, misconceptionLabels: release.misconceptionLabels });
  await db.releases.put({ ...row, status: "published", publishedAt: release.publishedAt, validation });
  await db.curriculumHead.put({ id: "current", releaseId: release.id, revision: (head?.revision ?? 0) + 1 });
  return { published: true, ...size, differs: false };
}

/** Publishes the release if new and adds the demo school if this database has never had it. */
export async function seedDatabase(unit: Unit, release: CurriculumRelease, demo: () => Seed) {
  const [curriculum, marked] = await Promise.all([publishRelease(unit, release), demoSchool(unit)]);
  if (marked) return { curriculum, demo: null };
  const seed = demo();
  const id = seed.schools![0].id;
  const [taken] = await unit.send(sql`select 1 from school where id = ${id}`);
  if (taken) throw new Error(`School ${id} exists but this database is not marked as demo data. Nothing was changed.`);
  writeSeed(unit, seed);
  markDemo(unit, id);
  return { curriculum, demo: id };
}
export type SeedReport = Awaited<ReturnType<typeof seedDatabase>>;
