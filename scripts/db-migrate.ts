/** Applies the migrations in drizzle/ that this database does not have yet: npm run db:migrate [-- --test] */
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { fail, open } from "./db-connect";

async function main() {
  const { db, sql, target } = open();
  try {
    const count = async () => Number((await sql`select to_regclass('drizzle.__drizzle_migrations') is not null as there`)[0].there && (await sql`select count(*) as n from drizzle.__drizzle_migrations`)[0].n);
    const before = await count();
    await migrate(db, { migrationsFolder: "drizzle" });
    const after = await count();
    console.log(`${target}: ${after - before} migration(s) applied, ${after} in total.`);
  } finally {
    await sql.end();
  }
}

main().catch(fail);
