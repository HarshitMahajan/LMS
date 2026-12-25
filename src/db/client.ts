/** Server-only Postgres client. Nothing connects until getDb() is first called, so builds need no DATABASE_URL. */
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Database = PostgresJsDatabase<typeof schema>;

const globalForDb = globalThis as unknown as { keystoneDb?: { db: Database; sql: postgres.Sql } };

/** Seconds an unused connection is kept. Vercel pauses idle servers, and a connection that was open meanwhile may be dead. */
const idleTimeout = () => (process.env.VERCEL ? 5 : undefined);

/** prepare: false keeps the client compatible with transaction-mode poolers. We use no array types, so the lookup postgres.js does on every new connection is skipped. */
export function connect(url: string, max = 1) {
  const sql = postgres(url, { max, idle_timeout: idleTimeout(), prepare: false, fetch_types: false, onnotice: () => {} });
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
