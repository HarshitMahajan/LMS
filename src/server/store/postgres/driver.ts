/**
 * Runs statements on one connection, in the order they are given, without waiting for each other. postgres.js then
 * sends them back to back (a pipeline), so ten statements cost one round trip. PGlite runs them one at a time.
 */
import type { PGlite } from "@electric-sql/pglite";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { Sql } from "postgres";

export interface Connection {
  /** Starts immediately and resolves to rows as arrays. */
  run(text: string, params: unknown[]): Promise<unknown[][]>;
  release(): void;
}
export type Connect = () => Promise<Connection>;
/** Any Drizzle Postgres database, whatever its schema. Its client decides which driver below is used. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- drizzle's schema parameters are invariant
export type AnyPgDatabase = PgDatabase<PgQueryResultHKT, any, any>;

/**
 * Postgres type "unknown": the server works out the real type from the query, as it does for a quoted literal. Without
 * it postgres.js first asks the server for the parameter types, an extra round trip that also stalls the pipeline.
 */
const UNKNOWN = 705;

const text = (value: unknown) => (value === null || value === undefined ? null : value instanceof Date ? value.toISOString() : String(value));

const postgresJs = (sql: Sql): Connect => async () => {
  const connection = await sql.reserve();
  return {
    run: (query, params) =>
      connection.unsafe(query, params.map((p) => connection.typed(text(p) as never, UNKNOWN)) as never[]).values().execute() as unknown as Promise<unknown[][]>,
    release: () => connection.release(),
  };
};

const keep = (value: string) => value;
/** Dates stay text here; the column definitions turn them into Date objects for both drivers. */
const PARSERS = { 1082: keep, 1114: keep, 1184: keep };

/** One connection, so transactions take turns, also across repositories that share a client. */
const turns = new WeakMap<object, Promise<void>>();

const pglite = (client: PGlite): Connect => async () => {
  const before = turns.get(client);
  let release!: () => void;
  turns.set(client, new Promise<void>((resolve) => { release = resolve; }));
  await before;
  return {
    run: (query, params) =>
      client.query(query, params.map(text), { rowMode: "array", parsers: PARSERS, serializers: SERIALIZERS }).then((result) => result.rows as unknown as unknown[][]),
    release,
  };
};
/** Parameters arrive as text already; PGlite would otherwise encode a JSON string a second time. */
const SERIALIZERS = Object.fromEntries([16, 20, 21, 23, 25, 114, 1043, 1082, 1114, 1184, 3802].map((oid) => [oid, (value: string) => value]));

export function connector(db: AnyPgDatabase): Connect {
  const client = (db as unknown as { $client?: Partial<Sql> & Partial<PGlite> }).$client;
  if (typeof client?.reserve === "function") return postgresJs(client as unknown as Sql);
  if (typeof client?.query === "function" && typeof client.exec === "function") return pglite(client as unknown as PGlite);
  throw new Error("Unsupported database driver. Use drizzle-orm/postgres-js or drizzle-orm/pglite.");
}
