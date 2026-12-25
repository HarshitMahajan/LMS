/** Curriculum staff (answer keys) and safety staff (restricted cases). */
import type { Curriculum, CurriculumSkill, SafetyCase, SafetyCaseFilter, SafetyStatus } from "@/domain/contracts";
import { validateRelease } from "@/domain/rules/publish";
import { getItem, getSkill, release } from "../curriculum/release";
import { emailConfigured } from "../email";
import { HttpError } from "../errors";
import type { Database } from "../store/repository";
import type { Delivery, SafetyContact, SafetyRecord, UserRecord } from "../store/types";
import { nowIso } from "../util";
import { publishing } from "./authoring";
import { audit, skillRef } from "./common";
import { cancelSafetyAlerts, escalationMinutes } from "./notify";
import { emit } from "./outbox";
import { entriesOf } from "./safety-excerpt";

const describe = (id: string) => {
  const skill = getSkill(id)!;
  return { ...skillRef(id), objective: skill.objective, prerequisites: skill.prerequisites };
};

export function curriculum(actor: UserRecord): Curriculum {
  return {
    releaseId: release.id, title: release.title, publishedAt: release.publishedAt, framework: release.framework,
    skills: release.skills.map((skill) => {
      const poolCounts: Record<string, number> = {};
      for (const item of release.items) if (item.skillId === skill.id) poolCounts[item.pool] = (poolCounts[item.pool] ?? 0) + 1;
      return { ...describe(skill.id), poolCounts };
    }),
    validation: validateRelease(release),
    publishing: publishing(actor),
  };
}

export async function curriculumSkill(db: Database, id: string): Promise<CurriculumSkill> {
  const retirements = (await db.releases.get(release.id))?.retirements ?? [];
  const skill = getSkill(id);
  if (!skill) throw new HttpError(404, "That skill is not in this release.");
  return {
    skill: describe(id),
    lesson: skill.lesson,
    items: release.items.filter((i) => i.skillId === id).map((i) => ({
      id: i.id, pool: i.pool, ...(i.form ? { form: i.form } : {}), family: i.family, band: i.band,
      prompt: i.prompt, answer: i.answer, ...(i.choices ? { choices: i.choices } : {}),
      hints: i.hints,
    })),
    retired: retirements.flatMap(({ itemId, reason, at }) => {
      const item = getItem(itemId, release.id);
      return item?.skillId === id ? [{ id: itemId, prompt: item.prompt, pool: item.pool, reason, at }] : [];
    }),
  };
}

type SafetyRows = { deliveries: Delivery[]; contacts: SafetyContact[]; people: Map<string, string> };

async function safetyRows(db: Database, records: SafetyRecord[]): Promise<SafetyRows> {
  const [first] = records;
  if (!first) return { deliveries: [], contacts: [], people: new Map() };
  const ids = [...new Set(records.flatMap((r) => (r.acknowledgedBy ? [r.studentId, r.acknowledgedBy] : [r.studentId])))];
  const [deliveries, contacts, users] = await Promise.all([
    db.deliveries.list(records.length === 1 ? { safetyCaseId: first.id } : { schoolId: first.schoolId }),
    db.safetyContacts.list({ schoolId: first.schoolId }),
    Promise.all(ids.map((id) => db.users.get(id))),
  ]);
  return { deliveries, contacts, people: new Map(users.flatMap((u) => (u ? [[u.id, u.name]] : []))) };
}

function caseDto(record: SafetyRecord, { deliveries, contacts, people }: SafetyRows): SafetyCase {
  const alerts = deliveries.filter((d) => d.safetyCaseId === record.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.channel.localeCompare(b.channel));
  // Read from the alerts themselves, so a case only counts as delivered when an email was accepted.
  const accepted = alerts.flatMap((d) => (d.channel === "email" && d.status === "sent" && d.sentAt ? [d.sentAt] : [])).sort();
  const entries = entriesOf(record);
  return {
    id: record.id, category: record.category, studentId: record.studentId, studentName: people.get(record.studentId) ?? "Deleted student",
    excerpt: entries[0].text, entries, openedAt: record.openedAt, deliveredAt: accepted[0] ?? null, acknowledgedAt: record.acknowledgedAt,
    acknowledgedBy: record.acknowledgedBy ? people.get(record.acknowledgedBy) ?? "Removed account" : null,
    disposition: record.disposition,
    alerts: alerts.map((d) => ({
      id: d.id, channel: d.channel, status: d.status, attempts: d.attemptCount, createdAt: d.createdAt, sentAt: d.sentAt,
      recipient: d.channel === "in_app" ? null : contacts.find((c) => c.id === d.contactId)?.name ?? "Removed contact",
      nextAttemptAt: d.status === "queued" || d.status === "failed" ? d.nextAttemptAt : null, lastError: d.lastError,
    })),
  };
}

export async function safetyCases(db: Database, actor: UserRecord, filter: SafetyCaseFilter = "all"): Promise<SafetyCase[]> {
  const all = await db.safetyCases.list(filter === "open" ? { schoolId: actor.schoolId, acknowledgedAt: null } : { schoolId: actor.schoolId });
  const list = all.filter((c) => filter !== "acknowledged" || c.acknowledgedAt).sort(
    (a, b) => Number(Boolean(a.acknowledgedAt)) - Number(Boolean(b.acknowledgedAt)) || b.openedAt.localeCompare(a.openedAt),
  );
  const [rows, views] = await Promise.all([safetyRows(db, list), db.audit.list({ actorId: actor.id, action: "safety.queue_viewed" })]);
  // Recorded once an hour per person so background refreshes do not flood the trail.
  const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
  if (!views.some((a) => a.at > hourAgo)) await audit(db, actor, actor.schoolId, "safety.queue_viewed", `${list.length} case(s)`);
  return list.map((record) => caseDto(record, rows));
}

export async function alertSettings(db: Database, actor: UserRecord): Promise<Omit<SafetyStatus, "workerRunning" | "workerLastRunAt">> {
  const contacts = await db.safetyContacts.list({ schoolId: actor.schoolId, active: true });
  return { emailConfigured: emailConfigured(), activeContacts: contacts.length, escalationMinutes: escalationMinutes() };
}

export async function acknowledgeSafetyCase(db: Database, actor: UserRecord, id: string, disposition: string): Promise<SafetyCase> {
  const record = await db.safetyCases.get(id);
  if (!record || record.schoolId !== actor.schoolId) throw new HttpError(404, "That case was not found.");
  if (record.acknowledgedAt) throw new HttpError(409, "This case was already acknowledged.");
  const next = { ...record, acknowledgedAt: nowIso(), acknowledgedBy: actor.id, disposition };
  await Promise.all([
    db.safetyCases.put(next), cancelSafetyAlerts(db, id),
    audit(db, actor, actor.schoolId, "safety.case_acknowledged", `Safety case ${id}`),
    emit(db, { schoolId: actor.schoolId, type: "safety_case_acknowledged", actorId: actor.id, payload: { caseId: id } }),
  ]);
  return caseDto(next, await safetyRows(db, [next]));
}
