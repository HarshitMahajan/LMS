/** The rules every repository keeps, checked on memory and on Postgres (PGlite), then what only Postgres adds. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { contentOf } from "@/server/curriculum/compare";
import { release } from "@/server/curriculum/release";
import { createMemoryRepository, type Seed } from "@/server/store/memory";
import { createPostgresRepository, type Trace } from "@/server/store/postgres";
import { seedDatabase, writeSeed } from "@/server/store/postgres/seeding";
import { TABLE_NAMES } from "@/server/store/postgres/tables";
import type { Database, Repository } from "@/server/store/repository";
import { buildSeed } from "@/server/store/seed";
import { openRepository } from "./support/database";

const SCHOOL = "sch-cedar";
const NOW = new Date("2026-12-01T15:00:00.000Z");
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000).toISOString();

/** The demo school plus at least one row in every table the demo leaves empty. */
function fullSeed(): Seed {
  const seed = buildSeed(NOW);
  const preview = { importId: "imp-1", classId: "cls-math6", rows: [{ line: 1, externalId: "S1", name: "A \"quoted\" name", grade: "6", action: "create" as const, message: null }], summary: { create: 1, update: 0, unchanged: 0, deactivate: 0, error: 0 } };
  return {
    ...seed,
    safetyContacts: [{ id: "con-1", schoolId: SCHOOL, name: "First Adult", email: "first@example.test", priority: 1, active: true, createdAt: at(0) }],
    deliveries: [...seed.deliveries!, {
      id: "dlv-2", schoolId: SCHOOL, safetyCaseId: "case-seed-jonah", contactId: "con-1", channel: "email", template: "t", status: "abandoned", dedupeKey: "k2", attemptCount: 3,
      nextAttemptAt: at(5), sentAt: null, lastError: "timeout", createdAt: at(1),
    }],
    idempotency: [{ id: "usr-teacher:key-1", hash: "h", assignmentId: "asg-batch", assigned: 2 }],
    imports: [
      { id: "imp-1", schoolId: SCHOOL, classId: "cls-math6", createdBy: "usr-admin", createdAt: at(0), csv: "a,b\n1,2", preview, committed: null },
      { id: "imp-2", schoolId: SCHOOL, classId: "cls-math6", createdBy: "usr-admin", createdAt: at(1), csv: "", preview: { ...preview, importId: "imp-2" }, committed: { created: 1, updated: 2, deactivated: 3 } },
    ],
    outbox: [{ id: "out-1", schoolId: SCHOOL, type: "x.y", actorId: null, subjectId: "stu-ana", sessionId: null, payload: { n: 1, ok: true, none: null, word: "w" }, occurredAt: at(0), availableAt: at(1), publishedAt: null, attemptCount: 2 }],
    authorizations: [{ id: "aut-1", schoolId: SCHOOL, kind: "guardian_consent", subjectUserId: "stu-ana", grantedByName: "Parent", documentRef: null, grantedAt: at(0), expiresAt: at(99), revokedAt: null }],
    authSessions: [{ id: "a".repeat(64), userId: "stu-ana", method: "student_pin", createdAt: at(0), expiresAt: at(60) }],
    credentials: [{ id: "usr-teacher", secretHash: "scrypt$x", mustChange: true, failedAttempts: 2, lockedUntil: at(3), updatedAt: at(0) }],
    accountTokens: [{ id: "b".repeat(64), userId: "usr-teacher", purpose: "invite", createdBy: "usr-admin", createdAt: at(0), expiresAt: at(60), usedAt: null }],
    inquiries: [
      { id: "INQ-1", at: at(0), body: { name: "Pat", workEmail: "pat@example.test", role: "principal", school: "North", state: "OH", grades: "6", students: 30, source: "web" }, handedOffAt: null },
      { id: "INQ-2", at: at(1), body: { name: "Lee", workEmail: "lee@example.test", role: "teacher", school: "South", state: "OH", grades: "7", students: 20, needs: "Ratios" }, handedOffAt: at(4) },
    ],
    workerState: [{ id: "main", lastTickAt: at(0) }],
    curriculumDrafts: [
      { id: "drf-0", schoolId: SCHOOL, title: "Dropped", note: "", baseReleaseId: release.id, status: "discarded", revision: 2, createdBy: "usr-curriculum", createdAt: at(0), updatedAt: at(1), publishedReleaseId: null },
      { id: "drf-1", schoolId: SCHOOL, title: "Spring edits", note: "Why", baseReleaseId: release.id, status: "open", revision: 3, createdBy: "usr-curriculum", createdAt: at(1), updatedAt: at(2), publishedReleaseId: null },
    ],
    draftSkills: [{
      id: "drf-1:unit-rate", draftId: "drf-1", schoolId: SCHOOL, skillId: "unit-rate", revision: 4, content: contentOf(release, "unit-rate")!, status: "returned", authors: ["usr-curriculum"],
      submittedBy: "usr-curriculum", submittedAt: at(1), reviewedBy: "usr-curriculum-2", reviewedAt: at(2), comment: "Shorter", updatedBy: "usr-curriculum", updatedAt: at(1),
    }],
  };
}

const byId = (rows: { id: string }[]) => new Map(rows.map((row) => [row.id, row]));

for (const kind of ["memory", "postgres"] as const) {
  describe(`repository contract: ${kind}`, () => {
    let repository: Repository;
    let close = async () => {};
    const tx = <T>(fn: (db: Database) => Promise<T>) => repository.transaction(async (db) => { await db.scope(SCHOOL); return fn(db); });

    beforeAll(async () => {
      if (kind === "memory") repository = createMemoryRepository(fullSeed);
      else {
        const opened = await openRepository({ seed: fullSeed });
        repository = opened.repository;
        close = () => opened.client.close();
      }
    }, 60_000);
    afterAll(() => close());

    it("returns every record of every table exactly as written, in insertion order", async () => {
      const seed = fullSeed();
      for (const name of TABLE_NAMES) {
        const wanted = seed[name] as { id: string }[];
        expect(wanted?.length, `${name} has no sample row`).toBeGreaterThan(0);
        expect(await tx<unknown>((db) => db[name].list()), name).toEqual(wanted);
      }
    });

    it("stores the same record again without changing it", async () => {
      const seed = fullSeed();
      await tx(async (db) => {
        for (const name of TABLE_NAMES) {
          if (name === "audit") continue; // append-only
          for (const row of (seed[name] as { id: string }[]).slice(0, 3)) await (db[name] as { put(row: unknown): Promise<unknown> }).put(row);
        }
      });
      for (const name of TABLE_NAMES) {
        const rows = byId(await tx<{ id: string }[]>((db) => db[name].list()));
        for (const row of (seed[name] as { id: string }[]).slice(0, 3)) expect(rows.get(row.id), name).toEqual(row);
      }
    });

    it("gets by id, filters by equality, and treats null as a value", async () => {
      await tx(async (db) => {
        expect(await db.users.get("nobody")).toBeUndefined();
        expect((await db.users.get("stu-ana"))?.name).toBe("Ana Torres");
        const all = await db.enrollments.list({ classId: "cls-math6" });
        const active = await db.enrollments.list({ classId: "cls-math6", endedAt: null });
        expect(active).toEqual(all.filter((e) => e.endedAt === null));
        expect(active.length).toBeLessThan(all.length);
        expect((await db.sessions.list({ studentId: "stu-ana", closed: false })).every((s) => !s.closed)).toBe(true);
        expect(await db.audit.list({ actorId: null })).toHaveLength(1);
        expect(await db.audit.list({ actorId: "usr-teacher", action: "report.exported" })).toHaveLength(1);
        expect(await db.users.list({ schoolId: SCHOOL, externalId: "S1003" })).toHaveLength(1);
        expect(await db.users.list({ email: "NOBODY@example.test" })).toEqual([]);
        expect(await db.skillStates.get("stu-ana:none")).toBeUndefined();
        expect((await db.assignments.list({ studentId: "stu-elena", status: "done" })).length).toBeGreaterThan(0);
      });
    });

    it("answers many reads in one tick separately and correctly", async () => {
      await tx(async (db) => {
        const ids = (await db.users.list({ role: "student" })).map((u) => u.id);
        const lists = await Promise.all(ids.map((studentId) => db.assignments.list({ studentId })));
        lists.forEach((rows, i) => expect(rows.every((r) => r.studentId === ids[i])).toBe(true));
        expect(lists.flat()).toHaveLength((await db.assignments.list()).length);
        const states = await Promise.all(ids.map((id) => db.skillStates.get(`${id}:unit-rate`)));
        states.forEach((state, i) => state && expect(state.studentId).toBe(ids[i]));
      });
    });

    it("sees its own writes, in lists too, and hands out copies", async () => {
      await tx(async (db) => {
        const flag = (await db.flags.get("flg-chloe-struggle"))!;
        expect(await db.flags.list({ studentId: "stu-chloe", status: "open" })).toHaveLength(1);
        await db.flags.put({ ...flag, status: "resolved", resolvedAt: at(9), note: "ok" });
        expect(await db.flags.list({ studentId: "stu-chloe", status: "open" })).toHaveLength(0);
        expect(await db.flags.list({ studentId: "stu-chloe", status: "resolved" })).toHaveLength(1);
        const copy = (await db.flags.get(flag.id))!;
        copy.note = "changed outside";
        expect((await db.flags.get(flag.id))!.note).toBe("ok");
        await db.flags.put(flag);
      });
    });

    it("deletes, and ignores ids that do not exist", async () => {
      await tx(async (db) => {
        await db.events.put({ id: "evt-gone", studentId: "stu-ana", classId: "cls-math6", at: at(0), type: "t", label: "l", detail: "" });
        for (const name of TABLE_NAMES) if (name !== "audit") await db[name].delete("does-not-exist");
        await db.skillStates.delete("does-not:exist");
        await db.events.delete("evt-gone");
        expect(await db.events.get("evt-gone")).toBeUndefined();
      });
      expect(await tx((db) => db.events.get("evt-gone"))).toBeUndefined();
      expect(await tx((db) => db.users.list())).toHaveLength(fullSeed().users!.length);
    });

    it("undoes everything when the callback throws", async () => {
      const before = await tx((db) => db.classes.get("cls-math6"));
      await expect(tx(async (db) => {
        await db.classes.put({ ...before!, name: "Changed", version: before!.version + 1, teacherIds: [] });
        await db.events.put({ id: "evt-undone", studentId: "stu-ana", classId: "cls-math6", at: at(0), type: "t", label: "l", detail: "" });
        throw new Error("stop");
      })).rejects.toThrow("stop");
      expect(await tx((db) => db.classes.get("cls-math6"))).toEqual(before);
      expect(await tx((db) => db.events.get("evt-undone"))).toBeUndefined();
    });

    it("changes teachers, accommodations and the external id of existing records", async () => {
      await tx(async (db) => {
        const room = (await db.classes.get("cls-math7"))!;
        await db.classes.put({ ...room, teacherIds: ["usr-admin", ...room.teacherIds], version: room.version + 1 });
        const ana = (await db.users.get("stu-ana"))!;
        await db.users.put({ ...ana, name: "Ana T.", accommodations: ["Z first", "A second"], externalId: null, active: false });
      });
      const [room, ana] = await tx((db) => Promise.all([db.classes.get("cls-math7"), db.users.get("stu-ana")]));
      expect(room!.teacherIds[0]).toBe("usr-admin");
      expect(room!.teacherIds.length).toBeGreaterThan(1);
      expect(ana).toMatchObject({ name: "Ana T.", accommodations: ["Z first", "A second"], externalId: null, active: false });
      await tx(async (db) => { await db.classes.put({ ...room!, teacherIds: [], version: room!.version + 1 }); });
      expect((await tx((db) => db.classes.get("cls-math7")))!).toMatchObject({ teacherIds: [], version: room!.version + 1 });
    });

    it("counts a class version up once per change", async () => {
      const read = () => tx(async (db) => (await db.classes.get("cls-math6"))!);
      const before = await read();
      await tx(async (db) => { const room = (await db.classes.get("cls-math6"))!; await db.classes.put({ ...room, version: room.version + 1 }); });
      expect((await read()).version).toBe(before.version + 1);
    });
  });
}

describe("postgres only", () => {
  const NORTH: Seed = {
    schools: [{ id: "sch-north", name: "North", timeZone: "America/New_York" }],
    users: [
      { id: "adm-n", schoolId: "sch-north", name: "Nora", role: "school_admin", email: "nora@example.test", grade: null, externalId: null, active: true, accommodations: [] },
      { id: "stu-n", schoolId: "sch-north", name: "Nils", role: "student", email: null, grade: 6, externalId: "S1001", active: true, accommodations: [] },
    ],
    classes: [{ id: "cls-n", schoolId: "sch-north", name: "N", grade: 6, period: "1", teacherIds: [], version: 1, joinCode: "NORTH1", archivedAt: null }],
    enrollments: [{ id: "enr-n", classId: "cls-n", studentId: "stu-n", startedAt: at(0), endedAt: null }],
    events: [{ id: "evt-n", studentId: "stu-n", classId: "cls-n", at: at(0), type: "t", label: "l", detail: "" }],
    credentials: [{ id: "adm-n", secretHash: "north-secret", mustChange: false, failedAttempts: 0, lockedUntil: null, updatedAt: at(0) }],
    authSessions: [{ id: "n".repeat(64), userId: "adm-n", method: "password", createdAt: at(0), expiresAt: at(60) }],
  };
  let opened: Awaited<ReturnType<typeof openRepository>>;
  let repository: Repository;
  const traces: Trace[] = [];
  beforeAll(async () => {
    opened = await openRepository({ demo: () => buildSeed(NOW), onTrace: (t) => traces.push(t) });
    await opened.run(async (unit) => writeSeed(unit, NORTH));
    repository = opened.repository;
  }, 60_000);
  afterAll(() => opened.client.close());
  const inCedar = <T>(fn: (db: Database) => Promise<T>) => repository.transaction(async (db) => { await db.scope(SCHOOL); return fn(db); });
  const inNorth = <T>(fn: (db: Database) => Promise<T>) => repository.transaction(async (db) => { await db.scope("sch-north"); return fn(db); });

  it("hides every other school's rows from a scoped transaction", async () => {
    await inCedar(async (db) => {
      expect((await db.schools.list()).map((x) => x.id)).toEqual([SCHOOL]);
      const found = await Promise.all([
        db.schools.get("sch-north"), db.users.get("stu-n"), db.users.get("adm-n"), db.classes.get("cls-n"), db.enrollments.get("enr-n"), db.events.get("evt-n"),
        db.credentials.get("adm-n"), db.authSessions.get("n".repeat(64)),
      ]);
      expect(found.every((row) => row === undefined)).toBe(true);
      expect(await db.users.list({ externalId: "S1001" })).toHaveLength(1);
      expect(await db.credentials.list()).toEqual([]);
      for (const name of TABLE_NAMES) expect(JSON.stringify(await db[name].list()), name).not.toMatch(/sch-north|stu-n"|adm-n"/);
    });
  });

  it("does not let a scoped transaction write into another school", async () => {
    const nils = await inNorth((db) => db.users.get("stu-n"));
    await expect(inCedar((db) => db.users.put({ ...nils!, name: "Taken" }))).rejects.toThrow();
    await expect(inCedar((db) => db.classes.put({ ...NORTH.classes![0], name: "Taken" }))).rejects.toThrow(/row-level security/);
    await expect(inCedar((db) => db.events.put({ ...NORTH.events![0], label: "Taken" }))).rejects.toThrow();
    await inCedar(async (db) => { await db.events.delete("evt-n"); await db.users.delete("stu-n"); await db.classes.delete("cls-n"); });
    expect(await inNorth(async (db) => [await db.users.get("stu-n"), (await db.classes.get("cls-n"))!.name, (await db.events.get("evt-n"))!.label])).toEqual([nils, "N", "l"]);
  });

  it("stays with one school and refuses learner writes without one", async () => {
    await expect(repository.transaction(async (db) => { await db.scope(SCHOOL); await db.scope("sch-north"); })).rejects.toThrow(/another school/);
    await expect(repository.transaction((db) => db.events.put({ ...NORTH.events![0], id: "evt-x" }))).rejects.toThrow(/db\.scope/);
  });

  it("limits a signed-in request to the person's school even when nobody called scope", async () => {
    await repository.transaction(async (db) => {
      const session = await db.authSessions.get("n".repeat(64));
      expect((await db.users.get(session!.userId))!.name).toBe("Nora");
      expect((await db.users.list()).map((u) => u.id)).toEqual(["adm-n", "stu-n"]);
      expect(await db.users.get("stu-ana")).toBeUndefined();
    });
  });

  it("brings a signed-in person's rows along exactly as a plain read returns them", async () => {
    for (const userId of ["stu-farid", "stu-chloe", "stu-elena", "usr-teacher"]) {
      const id = userId.padEnd(64, "0");
      await repository.transaction((db) => db.authSessions.put({ id, userId, method: "demo", createdAt: at(0), expiresAt: at(60) }));
      const rows = async (db: Database) => {
        const open = await db.sessions.list({ studentId: userId, closed: false });
        return {
          open, one: await Promise.all([db.presence.get(userId), db.placements.get(userId), db.streaks.get(userId), db.schools.get(SCHOOL)]),
          lists: await Promise.all([
            db.enrollments.list({ studentId: userId, endedAt: null }), db.assignments.list({ studentId: userId }), db.skillStates.list({ studentId: userId }),
            db.activity.list({ studentId: userId }), db.classes.list({ schoolId: SCHOOL }), ...open.map((s) => db.messages.list({ sessionId: s.id })),
          ]),
        };
      };
      const plain = await inCedar(rows);
      expect(await repository.transaction(async (db) => { await db.authSessions.get(id); return rows(db); }), userId).toEqual(plain);
    }
  });

  it("keeps sign-in secrets and system tables out of reach of the restricted role", async () => {
    for (const table of ["credential", "account_token", "auth_session", "worker_state", "system_setting"]) {
      await expect(opened.client.transaction(async (tx) => {
        await tx.exec("set local role keystone_app; select set_config('app.school_id', 'sch-cedar', true), set_config('app.system', 'on', true)");
        await tx.query(`select 1 from ${table}`);
      }), table).rejects.toThrow(/permission denied/);
    }
  });

  it("reports a broken rule at the end of the transaction and keeps nothing", async () => {
    await expect(inCedar(async (db) => {
      await db.events.put({ id: "evt-half", studentId: "stu-ana", classId: "cls-math6", at: at(0), type: "t", label: "l", detail: "" });
      await db.enrollments.put({ id: "enr-bad", classId: "cls-math6", studentId: "no-such-student", startedAt: at(0), endedAt: null });
    })).rejects.toThrow(/foreign key/);
    expect(await inCedar((db) => db.events.get("evt-half"))).toBeUndefined();
  });

  it("stores text Postgres cannot hold without failing", async () => {
    await inCedar((db) => db.events.put({ id: "evt-odd", studentId: "stu-ana", classId: "cls-math6", at: at(0), type: "t", label: "a\0b", detail: "x\ud800y 🙂" }));
    expect(await inCedar((db) => db.events.get("evt-odd"))).toMatchObject({ label: "ab", detail: "x\ufffdy 🙂" });
  });

  it("merges reads made together into one round trip per wave", async () => {
    traces.length = 0;
    await inCedar(async (db) => {
      const students = await db.users.list({ role: "student" });
      await Promise.all(students.map((u) => Promise.all([db.presence.get(u.id), db.sessions.list({ studentId: u.id, closed: false }), db.skillStates.list({ studentId: u.id })])));
    });
    // begin, role, context, users, three merged reads, commit
    expect(traces).toMatchObject([{ statements: 8, outcome: "read", attempt: 1 }]);
    expect(traces[0].roundTrips).toBeLessThanOrEqual(3);
  });

  it("resets the demo school and nothing else", async () => {
    await inCedar(async (db) => {
      await db.users.put({ ...(await db.users.get("stu-ana"))!, id: "stu-new", externalId: "NEW", email: null });
      await db.classes.put({ ...(await db.classes.get("cls-math6"))!, name: "Renamed" });
    });
    await repository.transaction((db) => db.authSessions.put({ id: "k".repeat(64), userId: "stu-keira", method: "demo", createdAt: at(0), expiresAt: at(60) }));
    const north = await inNorth((db) => Promise.all(TABLE_NAMES.map((name) => db[name].list())));
    await repository.reset();
    const seed = buildSeed(NOW);
    await inCedar(async (db) => {
      for (const name of TABLE_NAMES) if (seed[name] && !["schools"].includes(name)) expect(await db[name].list(), name).toEqual(seed[name]);
      expect(await db.users.get("stu-new")).toBeUndefined();
      expect(await db.authSessions.get("k".repeat(64)), "still signed in").toBeDefined();
    });
    expect(await inNorth((db) => Promise.all(TABLE_NAMES.map((name) => db[name].list())))).toEqual(north);
  });

  it("refuses to reset when demo mode is off or the database is not a demo", async () => {
    const seed = () => buildSeed(NOW);
    const off = createPostgresRepository(opened.db, { demo: { allowed: () => false, seed } });
    await expect(off.reset()).rejects.toThrow(/Demo mode is off/);
    await expect(createPostgresRepository(opened.db).reset()).rejects.toThrow(/Demo mode is off/);
    await opened.client.exec("update system_setting set value = '{\"schoolId\":\"sch-north\"}' where key = 'demo_school'");
    await expect(repository.reset()).rejects.toThrow(/not marked/);
    await opened.client.exec("delete from system_setting");
    await expect(repository.reset()).rejects.toThrow(/not marked/);
    expect(await inNorth((db) => db.users.list())).toHaveLength(2);
  });
});

describe("seeding", () => {
  it("publishes once, seeds once, and accepts a later release", async () => {
    const { client, run } = await openRepository();
    const demo = () => buildSeed(NOW);
    try {
      expect(await run((unit) => seedDatabase(unit, release, demo))).toMatchObject({ curriculum: { published: false, differs: false }, demo: SCHOOL });
      expect(await run((unit) => seedDatabase(unit, release, demo))).toMatchObject({ curriculum: { published: false }, demo: null });
      const next = { ...release, id: "release-next" };
      expect(await run((unit) => seedDatabase(unit, next, demo))).toMatchObject({ curriculum: { published: true, items: release.items.length }, demo: null });
      expect(await run((unit) => seedDatabase(unit, { ...next, items: next.items.slice(1) }, demo))).toMatchObject({ curriculum: { published: false, differs: true } });
      await expect(run((unit) => seedDatabase(unit, { ...release, id: "release-bad", items: [] }, demo))).rejects.toThrow(/not ready to publish/);
      const rows = await client.query("select id, status from curriculum_release order by created_at, id");
      expect(rows.rows).toHaveLength(2);
      expect(rows.rows.every((r) => (r as { status: string }).status === "published")).toBe(true);
    } finally {
      await client.close();
    }
  }, 60_000);

  it("refuses to seed the demo over an unmarked school with the same id", async () => {
    const { client, run } = await openRepository({ seed: () => ({ schools: [{ id: SCHOOL, name: "Real", timeZone: "America/Chicago" }] }) });
    try {
      await expect(run((unit) => seedDatabase(unit, release, () => buildSeed(NOW)))).rejects.toThrow(/not marked as demo data/);
      expect((await client.query("select name from school")).rows).toEqual([{ name: "Real" }]);
    } finally {
      await client.close();
    }
  }, 60_000);
});
