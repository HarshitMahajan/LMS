/** Storage boundary. Services only see these interfaces; memory.ts and postgres/ implement them. */
import type { Role } from "@/domain/enums";
import type { Tables } from "./types";

export interface Table<T extends { id: string }> {
  get(id: string): Promise<T | undefined>;
  /** Equality filter; null matches only null. Rows come back in insertion order. */
  list(where?: Partial<T>): Promise<T[]>;
  /** Inserts or replaces. */
  put(row: T): Promise<T>;
  /** Deleting an unknown id does nothing. */
  delete(id: string): Promise<void>;
}

/** Records kept per student that `loadRoster` can bring along. "sessions" means the open ones. */
export type LearnerRecords = "sessions" | "presence" | "flags" | "assignments" | "skillStates" | "placements";

export type Database = { [K in keyof Tables]: Table<Tables[K]> } & {
  /**
   * Limits the rest of the transaction to one school. Call it as soon as the school is known: right after
   * `authenticate`, or first thing in a worker job. On Postgres it switches to the restricted role, so rows of other
   * schools become invisible and unwritable; memory ignores it. A transaction cannot move on to a second school.
   */
  scope(schoolId: string): Promise<void>;
  /**
   * Speed only. Fetches the current students of these classes, and the named records of each, in one round trip, so the
   * reads that follow are answered without asking again. Memory ignores it, and nothing may depend on it.
   */
  loadRoster(classIds: string[], records: LearnerRecords[]): Promise<void>;
};

export interface Hint { roles?: readonly Role[] }

export interface Repository {
  /**
   * Runs `fn` atomically, and a thrown error discards its writes. When two transactions clash on Postgres one of them
   * runs again from the start, so `fn` must not change anything outside `db` (no email, no pushing to outer arrays).
   * On Postgres a write that breaks a database rule is reported when the transaction ends, not by `put` itself.
   * `roles` says who can be signed in, which decides what is fetched along with the session. It grants nothing.
   */
  transaction<T>(fn: (db: Database) => Promise<T>, hint?: Hint): Promise<T>;
  /** Restores the demo school. Its signed-in sessions survive. Postgres refuses unless the database was seeded as a demo. */
  reset(): Promise<void>;
}
