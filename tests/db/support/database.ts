/** A fresh in-process Postgres (PGlite) with every migration applied and the current release published. */
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "@/db/schema";
import { release } from "@/server/curriculum/release";
import type { Seed } from "@/server/store/memory";
import type { Repository } from "@/server/store/repository";
import { createPostgresRepository, createRunner, type Options } from "@/server/store/postgres";
import type { AnyPgDatabase } from "@/server/store/postgres/driver";
import { publishRelease, seedDatabase, writeSeed } from "@/server/store/postgres/seeding";

export async function openDatabase() {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  return { client, db: db as unknown as AnyPgDatabase };
}

/** With `demo` the database is marked as demo data, the way `npm run db:seed` leaves it. */
export async function openRepository(input: { demo?: () => Seed; seed?: () => Seed } & Omit<Options, "demo"> = {}) {
  const { client, db } = await openDatabase();
  const { demo, seed, ...options } = input;
  const run = createRunner(db);
  if (demo) await run((unit) => seedDatabase(unit, release, demo));
  else await run(async (unit) => { await publishRelease(unit, release); if (seed) writeSeed(unit, seed()); });
  return { client, db, run, repository: createPostgresRepository(db, { ...options, ...(demo ? { demo: { allowed: () => true, seed: demo } } : {}) }) };
}

/**
 * Test files arrange data directly, without naming a school; memory does not mind. Those calls are retried inside
 * `school`. Calls made by the application get no such help, so a missing `scope` there still fails the test.
 */
export function arranged(repository: Repository, school: string): Repository["transaction"] {
  return async (fn, hint) => {
    const caller = new Error().stack?.split("\n")[2] ?? "";
    try {
      return await repository.transaction(fn, hint);
    } catch (error) {
      if (!/[\\/]tests[\\/]/.test(caller) || !(error as Error).message.startsWith("Call db.scope")) throw error;
      return repository.transaction(async (db) => { await db.scope(school); return fn(db); });
    }
  };
}
