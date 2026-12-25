/** Repository on Postgres. See unit.ts for how a transaction talks to the database and docs/DATA_MODEL.md for why. */
import { sql } from "drizzle-orm";
import { HttpError } from "../../errors";
import type { Seed } from "../memory";
import type { Hint, Repository } from "../repository";
import { connector, type AnyPgDatabase } from "./driver";
import { clearDemoSchool, demoSchool, writeSeed } from "./seeding";
import { Unit } from "./unit";

/** `ms` starts once a connection is free; `waited` is the time before that. */
export interface Trace { statements: number; roundTrips: number; waited: number; ms: number; attempt: number; outcome: "read" | "committed" | "failed" }

export interface Options {
  /** What `reset` restores, and whether this deployment may do that at all. */
  demo?: { allowed: () => boolean; seed: () => Seed };
  /**
   * The default already sees one unchanging snapshot, and writes to one learner's records clash on purpose (see
   * Unit.mark). "serializable" adds nothing the services rely on and aborts unrelated students on small tables.
   */
  isolation?: "repeatable read" | "serializable";
  onTrace?: (trace: Trace) => void;
}

const CLASHES = new Set(["40001", "40P01"]);
const DUPLICATE = "23505";
const MAX_ATTEMPTS = 8;
/** A duplicate key usually means another request just did the same thing. Running again lets the service see it. */
const MAX_DUPLICATES = 2;

const codeOf = (error: unknown) => (error as { code?: string } | null)?.code;
const wait = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });
const logTrace = ({ outcome, statements, roundTrips, waited, ms, attempt }: Trace) =>
  console.info(`[db] ${outcome}: ${statements} statements, ${roundTrips} round trips, ${ms} ms${waited > 5 ? ` after waiting ${waited} ms for a connection` : ""}${attempt > 1 ? `, attempt ${attempt}` : ""}`);

/** Runs `job` in one transaction, again from the start when it clashed with another one. */
export function createRunner(db: AnyPgDatabase, { isolation = "repeatable read", onTrace = process.env.DB_TRACE === "1" ? logTrace : undefined }: Options = {}) {
  const connect = connector(db);

  async function once<T>(job: (unit: Unit) => Promise<T>, attempt: number, hint?: Hint): Promise<T> {
    const asked = performance.now();
    const connection = await connect();
    const started = performance.now();
    const unit = new Unit(connection, hint?.roles);
    let outcome: Trace["outcome"] = "failed";
    try {
      unit.begin(isolation);
      const result = await job(unit);
      await unit.commit();
      outcome = unit.wrote ? "committed" : "read";
      return result;
    } catch (error) {
      unit.rollback();
      throw unit.failure ? unit.failure.error : error;
    } finally {
      const trace = { statements: unit.statements, roundTrips: unit.roundTrips, waited: Math.round(started - asked), ms: Math.round(performance.now() - started), attempt, outcome };
      onTrace?.(trace);
      // The answer does not wait for the last statements (a rollback, or the commit of a read), but the connection does.
      void unit.settled().then(() => connection.release());
    }
  }

  return async <T>(job: (unit: Unit) => Promise<T>, hint?: Hint): Promise<T> => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await once(job, attempt, hint);
      } catch (error) {
        const code = codeOf(error);
        const again = CLASHES.has(code ?? "") ? attempt < MAX_ATTEMPTS : code === DUPLICATE && attempt <= MAX_DUPLICATES;
        if (!again) throw error;
        await wait(Math.random() * Math.min(200, 10 * 2 ** attempt));
      }
    }
  };
}

export function createPostgresRepository(db: AnyPgDatabase, options: Options = {}): Repository {
  const run = createRunner(db, options);
  return {
    transaction: (fn, hint) => run((unit) => fn(unit.database()), hint),
    async reset() {
      const { demo } = options;
      if (!demo?.allowed()) throw new HttpError(403, "Demo mode is off, so nothing was reset.");
      const seed = demo.seed();
      await run(async (unit) => {
        const marked = await demoSchool(unit);
        if (!marked || seed.schools?.length !== 1 || seed.schools[0].id !== marked) {
          throw new HttpError(409, "This database is not marked as demo data, so nothing was reset.");
        }
        clearDemoSchool(unit, marked, (seed.users ?? []).map((user) => user.id));
        writeSeed(unit, seed);
        void unit.send(sql`update system_setting set value = value || ${JSON.stringify({ seededAt: new Date().toISOString() })}::jsonb, updated_at = now() where key = 'demo_school'`);
      });
    },
  };
}
