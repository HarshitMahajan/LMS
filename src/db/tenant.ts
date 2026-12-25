/**
 * Tenant scoping. All tenant data access goes through one of these, which opens a transaction, drops to the
 * restricted keystone_app role and sets the transaction-local context the row level security policies read.
 * RLS is the backstop: queries should still filter by school_id (and use the school-leading indexes).
 */
import { sql, type ExtractTablesWithRelations } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT, PgTransaction } from "drizzle-orm/pg-core";
import type * as schema from "./schema";

type Schema = typeof schema;
export type Tx<Q extends PgQueryResultHKT = PgQueryResultHKT> = PgTransaction<Q, Schema, ExtractTablesWithRelations<Schema>>;

async function scoped<Q extends PgQueryResultHKT, T>(
  db: PgDatabase<Q, Schema>,
  context: { schoolId: string; userId: string; system: boolean },
  run: (tx: Tx<Q>) => Promise<T>,
): Promise<T> {
  if (!context.schoolId) throw new Error("A school id is required for tenant data access.");
  return db.transaction(async (tx) => {
    await tx.execute(sql`set local role keystone_app`);
    await tx.execute(sql`select set_config('app.school_id', ${context.schoolId}, true),
      set_config('app.user_id', ${context.userId}, true), set_config('app.system', ${context.system ? "on" : "off"}, true)`);
    return run(tx as Tx<Q>);
  });
}

/** Acting as a signed-in person. Their role and classes are read from the database, not trusted from the caller. */
export function withTenant<Q extends PgQueryResultHKT, T>(db: PgDatabase<Q, Schema>, actor: { schoolId: string; userId: string }, run: (tx: Tx<Q>) => Promise<T>) {
  return scoped(db, { schoolId: actor.schoolId, userId: actor.userId, system: false }, run);
}

/**
 * Trusted server work inside one school: scoring (answer keys), flags, safety cases, workers, verified deletion.
 * Never pass client input straight into a query made with this context without authorizing it first.
 */
export function withSchoolSystem<Q extends PgQueryResultHKT, T>(db: PgDatabase<Q, Schema>, schoolId: string, run: (tx: Tx<Q>) => Promise<T>) {
  return scoped(db, { schoolId, userId: "", system: true }, run);
}
