import { sql } from "drizzle-orm";
import { bigint, check, text, timestamp, type AnyPgColumn } from "drizzle-orm/pg-core";

/** Text ids so authored keys and mock ids survive a move to Postgres; new rows default to a UUID. */
export const id = () => text("id").primaryKey().default(sql`gen_random_uuid()::text`);

export const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
export const createdAt = () => ts("created_at").notNull().defaultNow();
export const updatedAt = () => ts("updated_at").notNull().defaultNow().$onUpdate(() => new Date());

/** Insertion order. Lists come back in the order rows were first written, whatever their ids or clocks say. */
export const seq = () => bigint("seq", { mode: "number" }).generatedAlwaysAsIdentity();

/** CHECK that a text column holds one of the listed values. Values are trusted source constants. */
export const oneOf = (name: string, column: AnyPgColumn, values: readonly string[]) =>
  check(name, sql`${column} in (${sql.raw(values.map((v) => `'${v}'`).join(", "))})`);
