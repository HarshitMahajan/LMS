/** Read-only report on a database: migrations, row level security, releases and row counts. npm run db:check [-- --test] */
import { readFileSync } from "node:fs";
import { release } from "@/server/curriculum/release";
import { fail, open } from "./db-connect";

/** Tables without row level security, and why that is right: keystone_app has no rights on them, or they hold no school data. */
const OWNER_ONLY = ["auth_session", "credential", "account_token", "worker_state", "system_setting", "inquiry", "rubric", "household", "child_profile", "entitlement", "billing_event"];

async function main() {
  const { sql, target } = open(4);
  const problems: string[] = [];
  try {
    const [[server], [there]] = await Promise.all([
      sql`select current_setting('server_version') as version`, sql`select to_regclass('drizzle.__drizzle_migrations') is not null as ok`,
    ]);
    const wanted = (JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8")) as { entries: { tag: string }[] }).entries;
    const applied = there.ok ? Number((await sql`select count(*) as n from drizzle.__drizzle_migrations`)[0].n) : 0;
    console.log(`${target}: PostgreSQL ${server.version}, ${applied} of ${wanted.length} migrations applied`);
    if (applied !== wanted.length) return void console.log(`Missing: ${wanted.slice(applied).map((m) => m.tag).join(", ")}. Run npm run db:migrate.`), void (process.exitCode = 1);

    const tables = await sql<{ name: string; rls: boolean; reachable: boolean }[]>`
      select c.relname as name, c.relrowsecurity as rls, has_table_privilege('keystone_app', c.oid, 'select') as reachable
      from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' order by 1`;
    const [counts, releases, demo, role] = await Promise.all([
      sql.unsafe(tables.map((t) => `select '${t.name}' as name, count(*)::int as n from "${t.name}"`).join(" union all ")),
      sql`select id, status, (select count(*)::int from skill_version v where v.release_id = r.id) as skills, (select count(*)::int from item_version v where v.release_id = r.id) as items from curriculum_release r order by created_at`,
      sql`select value from system_setting where key = 'demo_school'`,
      sql`select pg_has_role(current_user, 'keystone_app', 'set') as ok`.catch(() => [{ ok: false }]),
    ]);
    for (const t of tables) {
      if (!t.rls && !OWNER_ONLY.includes(t.name)) problems.push(`${t.name} has no row level security`);
      if (["auth_session", "credential", "account_token", "worker_state", "system_setting"].includes(t.name) && t.reachable) problems.push(`keystone_app can read ${t.name}`);
    }
    if (!role[0].ok) problems.push("this role cannot switch to keystone_app");
    console.log(`Row level security: on for ${tables.filter((t) => t.rls).length} of ${tables.length} tables; the rest are closed to the app role or hold no school data`);
    for (const r of releases) console.log(`Release ${r.id}: ${r.status}, ${r.skills} skills, ${r.items} items`);
    const [head] = await sql`select h.release_id as id, r.base_release_id is not null as authored from curriculum_head h join curriculum_release r on r.id = h.release_id`;
    console.log(head ? `Serving release ${head.id}${head.authored ? ", published by curriculum staff" : ""}` : "Serving no stored release");
    const current = releases.find((r) => r.id === release.id);
    if (!head) problems.push("no release is marked as current; run npm run db:seed");
    // Once staff have published, content that ships with the app is no longer stored.
    if (head?.authored) console.log(`The release in the code (${release.id}) is ${current ? "stored as history" : "not stored"}`);
    else if (!current) problems.push(`release ${release.id} is not published here; run npm run db:seed`);
    else if (current.skills !== release.skills.length || current.items !== release.items.length) problems.push(`release ${release.id} differs from the code (${release.skills.length} skills, ${release.items.length} items)`);
    console.log(demo.length ? `Demo data: ${demo[0].value.schoolId}, seeded ${demo[0].value.seededAt}` : "Demo data: none, so a demo reset is refused");
    const filled = counts.filter((c) => c.n > 0);
    console.log(`Rows: ${filled.map((c) => `${c.name} ${c.n}`).join(", ") || "none"}`);
    for (const p of problems) console.error(`Problem: ${p}`);
    if (problems.length) process.exitCode = 1;
  } finally {
    await sql.end();
  }
}

main().catch(fail);
