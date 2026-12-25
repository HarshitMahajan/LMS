/** Building blocks for statements. Apart from tables.ts so that curriculum.ts and tables.ts do not import each other. */
import { getTableColumns, sql, type SQL } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";

export type Value = unknown;

const isSql = (value: Value): value is SQL => value instanceof Object && "queryChunks" in value;
/** One value for an insert or update: raw SQL as is, null as null, anything else through the column's encoder. */
const encoded = (column: PgColumn, value: Value): SQL => (isSql(value) ? sql`${value}` : value === null ? sql`null` : sql`${sql.param(value, column)}`);
const name = (column: PgColumn) => sql.identifier(column.name);
export const list = (parts: SQL[]) => sql.join(parts, sql`, `);

/** Insert, or update every given column except the `fixed` ones when the conflict target already exists. */
export function upsert(table: PgTable, rows: Record<string, Value>[], options: { target?: PgColumn[]; where?: SQL; fixed?: string[]; set?: Record<string, SQL>; skip?: boolean } = {}): SQL {
  const columns = getTableColumns(table) as Record<string, PgColumn>;
  const keys = Object.keys(rows[0]).filter((key) => rows[0][key] !== undefined);
  const values = list(rows.map((row) => sql`(${list(keys.map((key) => encoded(columns[key], row[key] === undefined ? null : row[key])))})`));
  const insert = sql`insert into ${table} (${list(keys.map((key) => sql`${name(columns[key])}`))}) values ${values}`;
  if (options.skip) return sql`${insert} on conflict do nothing`;
  if (!options.target) return insert;
  const { target, where, fixed = [], set = {} } = options;
  const updates = keys.filter((key) => !target.includes(columns[key]) && !fixed.includes(key))
    .map((key) => sql`${name(columns[key])} = ${set[key] ?? sql`excluded.${name(columns[key])}`}`);
  return sql`${insert} on conflict (${list(target.map((c) => sql`${name(c)}`))})${where ? sql` where ${where}` : sql``} do ${updates.length ? sql`update set ${list(updates)}` : sql`nothing`}`;
}
