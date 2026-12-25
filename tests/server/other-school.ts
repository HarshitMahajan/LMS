/** A second, busy school beside the demo one. Every id, name and email in it says "oak", so a leak shows up in any reply. */
import { release } from "@/server/curriculum/release";
import { getRepository } from "@/server/store";
import { buildSeed } from "@/server/store/seed";
import type { Database } from "@/server/store/repository";
import type { Tables } from "@/server/store/types";

export const OAK = "sch-oak";
/** The demo id of a record, as it is known in the other school. */
export const oak = (id: string) => (id === "sch-cedar" ? OAK : `oak-${id}`);
export const MARK = /oak/i;

type Row = { id: string } & Record<string, unknown>;
const SKIPPED = new Set<string>(["schools", "releases", "releaseContents", "curriculumHead"]);

/** The demo seed again under other ids and names, plus the records the demo does not have. */
function rows(): [keyof Tables, Row[]][] {
  const now = new Date();
  const seed = buildSeed(now) as unknown as Record<string, Row[]>;
  const ids = new Set(Object.values(seed).flatMap((table) => table.map((row) => row.id)));
  const renamed = (value: unknown): unknown => {
    if (typeof value === "string") return ids.has(value) || value.startsWith("history-") ? oak(value) : value;
    if (Array.isArray(value)) return value.map(renamed);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, renamed(v)]));
    return value;
  };
  const tables = Object.entries(seed).filter(([name]) => !SKIPPED.has(name)).map(([name, list]) => [name, list.map((row) => {
    const copy = renamed(row) as Row;
    if (name === "users") Object.assign(copy, { name: `Oakmark ${row.name}`, email: row.email && `oak-${row.email}`, externalId: row.externalId && `OAK-${row.externalId}` });
    if (name === "classes") Object.assign(copy, { name: `Oakmark ${row.name}`, joinCode: `OAK${row.joinCode}` });
    if (name === "skillStates") copy.id = oak(row.id);
    if (name === "messages") copy.text = `Oakmark ${row.text}`;
    if (name === "deliveries") copy.dedupeKey = `oak-${row.dedupeKey}`;
    if (name === "safetyCases") copy.excerpt = `Oakmark ${row.excerpt}`;
    return copy;
  })] as [keyof Tables, Row[]]);
  const at = now.toISOString();
  const later = new Date(now.getTime() + 86_400_000).toISOString();
  const admin = oak("usr-admin");
  return [
    ...tables,
    ["dataRequests", [{ id: "oak-request", schoolId: OAK, type: "access", status: "verified", studentId: oak("stu-ana"), requestedBy: "Oakmark parent", createdAt: at, completedAt: null, receipt: null }]],
    ["safetyContacts", [{ id: "oak-contact", schoolId: OAK, name: "Oakmark Counselor", email: "oak-counselor@school.example", priority: 1, active: true, createdAt: at }]],
    ["authorizations", [{
      id: "oak-authorization", schoolId: OAK, kind: "school_agreement", subjectUserId: null, grantedByName: "Oakmark Head", documentRef: "Oakmark folder",
      grantedAt: at, expiresAt: null, revokedAt: null,
    }]],
    ["accountTokens", [{ id: "oak-token", userId: oak("usr-teacher"), purpose: "reset", createdBy: admin, createdAt: at, expiresAt: later, usedAt: null }]],
    ["curriculumDrafts", [{
      id: "oak-draft", schoolId: OAK, title: "Oakmark draft", note: "Oakmark note", baseReleaseId: release.id, status: "open", revision: 1,
      createdBy: oak("usr-curriculum"), createdAt: at, updatedAt: at, publishedReleaseId: null,
    }]],
  ];
}

const inOak = <T>(fn: (db: Database) => Promise<T>) => getRepository().transaction(async (db) => { await db.scope(OAK); return fn(db); });

export async function openOtherSchool() {
  await getRepository().transaction((db) => db.schools.put({ id: OAK, name: "Oakmark School", timeZone: "America/Denver" }));
  const all = rows();
  // People and classes first: everything else refers to them.
  const first = ["users", "classes", "enrollments", "assignments", "sessions", "safetyCases"];
  const rank = (name: string) => (first.includes(name) ? first.indexOf(name) : first.length);
  await inOak(async (db) => {
    for (const [name, list] of all.sort(([a], [b]) => rank(a) - rank(b))) for (const row of list) void (db[name] as unknown as { put(row: Row): Promise<Row> }).put(row);
  });
}

/** Everything the other school holds, to compare before and after. Reading changes neither store. */
export const otherSchoolRecords = () => inOak(async (db) => {
  const names = [...new Set(rows().map(([name]) => name))].concat("schools", "imports", "idempotency", "outbox", "credentials", "draftSkills");
  const lists = await Promise.all(names.map((name) => (db[name] as unknown as { list(): Promise<Row[]> }).list()));
  return Object.fromEntries(names.map((name, i) => [name, lists[i].filter((row) => MARK.test(JSON.stringify(row))).sort((a, b) => a.id.localeCompare(b.id))]));
});
