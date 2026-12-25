/** How the worker opens transactions: one school at a time for school data, unscoped only for data that belongs to no school. */
import type { Database, Repository } from "../store/repository";

/** `fn` may run again after a clash with another worker, so it must not send, log or change anything outside `db`. */
export const inSchool = <T>(repository: Repository, schoolId: string, fn: (db: Database) => Promise<T>): Promise<T> =>
  repository.transaction(async (db) => {
    await db.scope(schoolId);
    return fn(db);
  });

/** For the school list, sign-ins, account links, inquiries and the worker's own state. */
export const inSystem = <T>(repository: Repository, fn: (db: Database) => Promise<T>): Promise<T> => repository.transaction(fn);
