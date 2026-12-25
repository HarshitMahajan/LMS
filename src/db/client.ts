/** Server-only Postgres client. Nothing connects until getDb() is first called, so builds need no DATABASE_URL. */
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Database = PostgresJsDatabase<typeof schema>;

const globalForDb = globalThis as unknown as { keystoneDb?: { db: Database; sql: postgres.Sql } };

/** prepare: false keeps the client compatible with transaction-mode poolers. We use no array types, so the lookup postgres.js does on every new connection is skipped. */
export function connect(url: string, max = 1) {
  const sql = postgres(url, { max, prepare: false, fetch_types: false, onnotice: () => {} });
  return { db: drizzle(sql, { schema }), sql };
}

export function getDb(): Database {
  if (!globalForDb.keystoneDb) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set. See .env.example.");
    globalForDb.keystoneDb = connect(url, Number(process.env.DATABASE_POOL_MAX ?? 10));
  }
  return globalForDb.keystoneDb.db;
}

export async function closeDb(): Promise<void> {
  await globalForDb.keystoneDb?.sql.end();
  globalForDb.keystoneDb = undefined;
}
