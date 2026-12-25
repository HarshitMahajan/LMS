/** `npm run test:pg` runs the server tests on Postgres: every test file gets its own migrated, seeded database. */
import { sql } from "drizzle-orm";
import { afterAll } from "vitest";
import type { Repository } from "@/server/store/repository";
import { removeSchool } from "@/server/store/postgres/seeding";
import { buildSeed } from "@/server/store/seed";
import { arranged, openRepository } from "./database";

const DEMO = "sch-cedar";
const { repository, client, run } = await openRepository({ demo: () => buildSeed(new Date()) });

const forTests: Repository = {
  transaction: arranged(repository, DEMO),
  /** Memory also forgets schools and inquiries that tests created. The real reset must leave those alone. */
  async reset() {
    await run(async (unit) => {
      const others = await unit.send(sql`select id from school where id <> ${DEMO}`);
      for (const [id] of others as string[][]) await removeSchool(unit, id);
      unit.wrote = true;
      void unit.send(sql`delete from inquiry`);
      void unit.send(sql`delete from worker_state`);
    });
    await repository.reset();
  },
};
(globalThis as { keystoneRepository?: Repository }).keystoneRepository = forTests;
afterAll(() => client.close());
