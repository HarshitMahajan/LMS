/**
 * Publishes the current curriculum release if this database does not have it, and adds the demo school the first time.
 * Safe to repeat. npm run db:seed [-- --test] [--no-demo]. Never add the demo school where real learners are kept.
 */
import { release } from "@/server/curriculum/release";
import { createRunner } from "@/server/store/postgres";
import { publishRelease, seedDatabase } from "@/server/store/postgres/seeding";
import { buildSeed } from "@/server/store/seed";
import { fail, open } from "./db-connect";

async function main() {
  const { db, sql, target } = open();
  try {
    const run = createRunner(db);
    const { curriculum, demo } = process.argv.includes("--no-demo")
      ? { curriculum: await run((unit) => publishRelease(unit, release)), demo: undefined }
      : await run((unit) => seedDatabase(unit, release, () => buildSeed(new Date())));
    console.log(`${target}: release ${release.id} ${curriculum.published ? "published" : curriculum.held ? "not stored" : "was already there"} (${curriculum.skills} skills, ${curriculum.items} items).`);
    if (curriculum.held) console.log(`Curriculum staff have published since (${curriculum.held}), and their release stays current. To bring in content from the code, import it into a draft and publish that.`);
    if (curriculum.differs) {
      console.error(`The code holds different content under the same release id (${release.skills.length} skills, ${release.items.length} items). A published release cannot change: give the new content a new id, then run this again.`);
      process.exitCode = 1;
    }
    if (demo !== undefined) console.log(demo ? `Demo school ${demo} added.` : "Demo school was already there and was left as it is.");
  } finally {
    await sql.end();
  }
}

main().catch(fail);
