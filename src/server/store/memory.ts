/** In-memory repository. Rows are copied on the way in and out, as a database would. */
import type { Database, Repository, Table } from "./repository";
import type { Tables } from "./types";

type Data = { [K in keyof Tables]: Map<string, Tables[K]> };
export type Seed = { [K in keyof Tables]?: Tables[K][] };

const NAMES: (keyof Tables)[] = [
  "schools", "classes", "users", "enrollments", "assignments", "sessions", "responses", "skillStates", "placements", "events",
  "messages", "flags", "streaks", "presence", "activity", "safetyCases", "dataRequests", "audit", "idempotency", "imports",
  "inquiries", "authSessions", "credentials", "accountTokens", "safetyContacts", "deliveries", "outbox", "authorizations", "workerState",
  "releases", "releaseContents", "curriculumHead", "curriculumDrafts", "draftSkills",
];

function load(seed: Seed): Data {
  const data = {} as Record<keyof Tables, Map<string, { id: string }>>;
  for (const name of NAMES) data[name] = new Map(((seed[name] ?? []) as { id: string }[]).map((row) => [row.id, structuredClone(row)]));
  return data as unknown as Data;
}

function table<T extends { id: string }>(rows: Map<string, T>, journal: (() => void)[]): Table<T> {
  const remember = (id: string) => {
    const before = rows.get(id);
    journal.push(() => (before ? rows.set(id, before) : rows.delete(id)));
  };
  return {
    async get(id) {
      const row = rows.get(id);
      return row && structuredClone(row);
    },
    async list(where) {
      const wanted = Object.entries(where ?? {});
      const out: T[] = [];
      for (const row of rows.values()) {
        if (wanted.every(([key, value]) => row[key as keyof T] === value)) out.push(structuredClone(row));
      }
      return out;
    },
    async put(row) {
      remember(row.id);
      rows.set(row.id, structuredClone(row));
      return row;
    },
    async delete(id) {
      remember(id);
      rows.delete(id);
    },
  };
}

export function createMemoryRepository(seed: () => Seed): Repository {
  let data = load(seed());
  let queue: Promise<unknown> = Promise.resolve();
  const exclusive = <T>(job: () => Promise<T>) => {
    const run = queue.then(job, job);
    queue = run.catch(() => undefined);
    return run;
  };
  return {
    transaction: (fn) =>
      exclusive(async () => {
        const journal: (() => void)[] = [];
        const tables = Object.fromEntries(NAMES.map((name) => [name, table(data[name] as Map<string, { id: string }>, journal)]));
        const db = { ...tables, scope: async () => {}, loadRoster: async () => {} } as unknown as Database;
        try {
          return await fn(db);
        } catch (error) {
          for (const undo of journal.reverse()) undo();
          throw error;
        }
      }),
    reset: () =>
      exclusive(async () => {
        // Published curriculum is shared by all schools, so resetting one school leaves it alone.
        const { authSessions, releases, releaseContents, curriculumHead } = data;
        data = { ...load(seed()), authSessions, releases, releaseContents, curriculumHead };
      }),
  };
}
