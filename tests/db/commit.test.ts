import { describe, expect, it } from "vitest";
import type { Connection } from "@/server/store/postgres/driver";
import { Unit } from "@/server/store/postgres/unit";

/** A connection that answers "commit" before it delivers the rejection of an earlier write, as postgres.js does. */
const connection = (reject: boolean, reply: string): Connection => ({
  run: (text) => {
    if (text === "commit") return Promise.resolve(Object.assign([], { command: reply }));
    if (!text.startsWith("insert") || !reject) return Promise.resolve([]);
    return new Promise((_, fail) => { setTimeout(() => fail(Object.assign(new Error("could not serialize access"), { code: "40001" })), 5); });
  },
  release: () => {},
});

async function save(reject: boolean, reply: string) {
  const unit = new Unit(connection(reject, reply));
  unit.begin("repeatable read");
  unit.scope("sch-one");
  await unit.database().presence.put({ id: "stu-one", lastSeenAt: new Date().toISOString(), lastActivityAt: null, pings: true, simulated: null } as never);
  await unit.commit();
}

describe("commit", () => {
  it("fails with the original error when a write was rejected, even if the commit is answered first", async () => {
    await expect(save(true, "ROLLBACK")).rejects.toMatchObject({ code: "40001" });
  });
  it("never reports a rolled back transaction as saved", async () => {
    await expect(save(false, "ROLLBACK")).rejects.toThrow("not saved");
  });
  it("succeeds when the database committed", async () => {
    await expect(save(false, "COMMIT")).resolves.toBeUndefined();
  });
});
