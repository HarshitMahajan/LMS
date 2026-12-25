/** Background work against the memory store. Email always goes to a fake; nothing leaves this process. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EmailError, type Email, type SendEmail } from "@/server/email";
import { emit } from "@/server/services/outbox";
import { queueSafetyAlerts } from "@/server/services/notify";
import { createMemoryRepository } from "@/server/store/memory";
import type { Database, Repository } from "@/server/store/repository";
import type { Delivery, SafetyContact, SafetyRecord, UserRecord } from "@/server/store/types";
import { BATCH, FIRST_SHARE, LEASE_MS, MAX_ATTEMPTS, backoffMs, takeTurns } from "@/server/worker/deliveries";
import { INQUIRY_ATTEMPTS } from "@/server/worker/housekeeping";
import { publishOutbox } from "@/server/worker/outbox";
import { runTick } from "@/server/worker/tick";

/** Set again for each test: records are stamped with the real time, and a slow machine can take minutes for this file. */
let start = new Date();
const after = (minutes: number) => new Date(start.getTime() + minutes * 60_000);
const contact = (id: string, schoolId: string, priority: number, active = true): SafetyContact =>
  ({ id, schoolId, name: `Contact ${id}`, email: `${id}@example.test`, priority, active, createdAt: start.toISOString() });
const student = (id: string, schoolId: string): UserRecord =>
  ({ id, schoolId, name: "Jordan Example", role: "student", email: null, grade: 6, externalId: null, active: true, accommodations: [] });
const safetyCase = (id: string, schoolId: string, studentId: string): SafetyRecord => ({
  id, schoolId, category: "self_harm", studentId, excerpt: "private words", openedAt: start.toISOString(), deliveredAt: null,
  acknowledgedAt: null, acknowledgedBy: null, disposition: null,
});

function build(contacts = [contact("second", "sch-a", 2), contact("first", "sch-a", 1), contact("off", "sch-a", 0, false), contact("other", "sch-b", 1)]) {
  return createMemoryRepository(() => ({
    schools: [{ id: "sch-a", name: "A", timeZone: "UTC" }, { id: "sch-b", name: "B", timeZone: "UTC" }],
    users: [student("stu-a", "sch-a"), student("stu-b", "sch-b")], safetyContacts: contacts,
  }));
}
async function openCase(repo: Repository, id = "case-1", schoolId = "sch-a", studentId = "stu-a") {
  await repo.transaction(async (db) => {
    const record = await db.safetyCases.put(safetyCase(id, schoolId, studentId));
    await queueSafetyAlerts(db, record);
  });
}
const read = (repo: Repository) => repo.transaction(async (db) => ({
  record: (await db.safetyCases.get("case-1"))!,
  emails: (await db.deliveries.list({ channel: "email" })).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  inApp: await db.deliveries.list({ channel: "in_app" }),
}));

/** Behaves like the real service: a repeated idempotency key is accepted but not sent again. */
function fakeInbox() {
  const calls: Email[] = [];
  const delivered = new Map<string, Email>();
  const send: SendEmail = async (email) => {
    calls.push(email);
    delivered.set(email.idempotencyKey, email);
    return { id: "accepted" };
  };
  return { send, calls, delivered, to: () => [...delivered.values()].map((e) => e.to) };
}
const failing = (kind: "temporary" | "rejected" | "configuration") => vi.fn<SendEmail>(async () => { throw new EmailError(kind, "test_failure"); });

beforeEach(() => {
  start = new Date();
  vi.stubEnv("RESEND_API_KEY", "test-key");
  vi.stubEnv("EMAIL_FROM", "alerts@example.test");
  vi.stubEnv("APP_URL", "https://app.example.test");
  vi.stubEnv("INQUIRY_EMAIL", "");
  vi.stubEnv("RESEND_INQUIRY_API_KEY", "");
  vi.stubEnv("SAFETY_ESCALATION_MINUTES", "");
  vi.stubGlobal("fetch", () => { throw new Error("Tests must not use the network"); });
  for (const level of ["log", "warn", "error"] as const) vi.spyOn(console, level).mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("safety alerts", () => {
  it("take turns between students, with new dangers first", () => {
    const row = (caseId: string, n: number): Delivery => ({
      id: `${caseId}-${n}`, schoolId: "sch-a", safetyCaseId: caseId, contactId: "first", channel: "email", template: "t", status: "queued",
      dedupeKey: `${caseId}-${n}`, attemptCount: 0, nextAttemptAt: null, sentAt: null, lastError: null, createdAt: after(n).toISOString(),
    });
    const cases = new Map<string, SafetyRecord>([
      ["busy", safetyCase("busy", "sch-a", "stu-1")], ["quiet", { ...safetyCase("quiet", "sch-a", "stu-2"), category: "other" }],
      ["late", { ...safetyCase("late", "sch-a", "stu-3"), category: "abuse" }], ["known", { ...safetyCase("known", "sch-a", "stu-4"), deliveredAt: start.toISOString() }],
    ]);
    const due = [...Array.from({ length: 6 }, (_, i) => row("busy", i)), row("quiet", 0), row("known", 1), row("late", 9)];
    expect(takeTurns(due, cases).map((d) => d.id)).toEqual(["busy-0", "late-9", "quiet-0", "known-1", "busy-1", "busy-2", "busy-3", "busy-4", "busy-5"]);
  });

  it("do not let one busy student or school hold up another", async () => {
    const repo = build();
    const inbox = fakeInbox();
    // One student with far more cases than a pass sends, opened before everyone else's.
    for (let i = 0; i < 30; i++) await openCase(repo, `case-many-${i}`);
    await repo.transaction((db) => db.users.put(student("stu-c", "sch-a")));
    await openCase(repo, "case-c", "sch-a", "stu-c");
    await openCase(repo, "case-b", "sch-b", "stu-b");
    await runTick(repo, after(1), inbox.send);
    expect(inbox.calls).toHaveLength(BATCH + 1);
    expect(inbox.to().slice(0, FIRST_SHARE + 1)).toContain("other@example.test");
    const delivered = (id: string) => repo.transaction(async (db) => (await db.safetyCases.get(id))!.deliveredAt);
    expect(await delivered("case-c")).not.toBeNull();
    expect(await delivered("case-b")).not.toBeNull();
  });

  it("emails the first active contact of that school only, and marks the case delivered only once accepted", async () => {
    const repo = build();
    const inbox = fakeInbox();
    await openCase(repo);
    expect((await read(repo)).record.deliveredAt).toBeNull();
    expect((await read(repo)).inApp).toHaveLength(1);
    const result = await runTick(repo, after(1), inbox.send);
    expect(result).toMatchObject({ sent: 1, errors: 0 });
    expect(inbox.to()).toEqual(["first@example.test"]);
    const { record, emails } = await read(repo);
    expect(record.deliveredAt).toBe(after(1).toISOString());
    expect(emails).toMatchObject([{ status: "sent", attemptCount: 1, nextAttemptAt: null, sentAt: after(1).toISOString() }]);
    await runTick(repo, after(2), inbox.send);
    expect(inbox.calls).toHaveLength(1);
  });

  it("puts no name, message, category or case id in the email", async () => {
    const repo = build();
    const inbox = fakeInbox();
    await openCase(repo);
    await runTick(repo, after(1), inbox.send);
    const { subject, text } = inbox.calls[0];
    expect(text).toContain("https://app.example.test/safety");
    expect(`${subject} ${text}`).not.toMatch(/Jordan|Example Student|private words|self.?harm|case-1|stu-a/i);
  });

  it("queues alerts once however often it is asked", async () => {
    const repo = build();
    await openCase(repo);
    await openCase(repo);
    const { emails, inApp } = await read(repo);
    expect([emails.length, inApp.length]).toEqual([1, 1]);
  });

  it("finds a case that was opened without alerts", async () => {
    const repo = build();
    const inbox = fakeInbox();
    await repo.transaction((db) => db.safetyCases.put(safetyCase("case-1", "sch-a", "stu-a")));
    await runTick(repo, after(1), inbox.send);
    expect(inbox.to()).toEqual(["first@example.test"]);
  });

  it("escalates in priority order after the configured time, and stops at the end of the list", async () => {
    vi.stubEnv("SAFETY_ESCALATION_MINUTES", "10");
    const repo = build();
    const inbox = fakeInbox();
    await openCase(repo);
    await runTick(repo, after(1), inbox.send);
    await runTick(repo, after(10), inbox.send);
    expect(inbox.to()).toEqual(["first@example.test"]);
    expect(await runTick(repo, after(12), inbox.send)).toMatchObject({ escalated: 1, sent: 1 });
    await runTick(repo, after(60), inbox.send);
    expect(inbox.to()).toEqual(["first@example.test", "second@example.test"]);
  });

  it("does not alert anyone about an acknowledged case", async () => {
    const repo = build();
    const inbox = fakeInbox();
    await openCase(repo);
    await repo.transaction(async (db) => db.safetyCases.put({ ...(await db.safetyCases.get("case-1"))!, acknowledgedAt: start.toISOString(), disposition: "Done" }));
    await runTick(repo, after(30), inbox.send);
    expect(inbox.calls).toHaveLength(0);
    expect((await read(repo)).emails).toMatchObject([{ status: "abandoned" }]);
  });

  it("skips a contact who was deactivated before the alert went out", async () => {
    const repo = build();
    const inbox = fakeInbox();
    await openCase(repo);
    await repo.transaction((db) => db.safetyContacts.put(contact("first", "sch-a", 1, false)));
    await runTick(repo, after(1), inbox.send);
    await runTick(repo, after(2), inbox.send);
    expect(inbox.to()).toEqual(["second@example.test"]);
  });
});

describe("retries", () => {
  it("backs off and gives up at the cap, then moves to the next contact", async () => {
    const repo = build([contact("first", "sch-a", 1)]);
    const send = failing("temporary");
    await openCase(repo);
    let now = after(1);
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      await runTick(repo, now, send);
      expect(send).toHaveBeenCalledTimes(attempt);
      const [delivery] = (await read(repo)).emails;
      expect(delivery.attemptCount).toBe(attempt);
      if (attempt === MAX_ATTEMPTS) break;
      expect(delivery.status).toBe("failed");
      expect(Date.parse(delivery.nextAttemptAt!) - now.getTime()).toBe(backoffMs(attempt));
      await runTick(repo, new Date(now.getTime() + backoffMs(attempt) - 1000), send);
      expect(send).toHaveBeenCalledTimes(attempt);
      now = new Date(now.getTime() + backoffMs(attempt));
    }
    const { emails, record } = await read(repo);
    expect(emails).toMatchObject([{ status: "abandoned", nextAttemptAt: null }]);
    expect(record.deliveredAt).toBeNull();
    await repo.transaction((db) => db.safetyContacts.put(contact("second", "sch-a", 2)));
    const inbox = fakeInbox();
    await runTick(repo, now, inbox.send);
    expect(inbox.to()).toEqual(["second@example.test"]);
  });

  it("moves on at once when an address is rejected", async () => {
    const repo = build();
    await openCase(repo);
    expect(await runTick(repo, after(1), failing("rejected"))).toMatchObject({ abandoned: 1 });
    const inbox = fakeInbox();
    await runTick(repo, after(2), inbox.send);
    expect(inbox.to()).toEqual(["second@example.test"]);
  });

  it("never uses up attempts on refused settings", async () => {
    const repo = build([contact("first", "sch-a", 1)]);
    await openCase(repo);
    for (let i = 0; i < 20; i++) await runTick(repo, after(1 + i * 5), failing("configuration"));
    expect((await read(repo)).emails).toMatchObject([{ status: "failed", attemptCount: 0 }]);
    const inbox = fakeInbox();
    await runTick(repo, after(200), inbox.send);
    expect(inbox.to()).toEqual(["first@example.test"]);
  });

  it("keeps alerts queued and unattempted while email is not configured, then sends them", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    const repo = build();
    const inbox = fakeInbox();
    await openCase(repo);
    await runTick(repo, after(60), inbox.send);
    expect(inbox.calls).toHaveLength(0);
    const { record, emails } = await read(repo);
    expect(record.deliveredAt).toBeNull();
    expect(emails).toMatchObject([{ status: "queued", attemptCount: 0 }]);
    vi.stubEnv("RESEND_API_KEY", "test-key");
    await runTick(repo, after(61), inbox.send);
    expect(inbox.to()).toContain("first@example.test");
  });
});

describe("crashes and concurrency", () => {
  it("does not send twice when the process dies between sending and recording", async () => {
    const repo = build([contact("first", "sch-a", 1)]);
    const inbox = fakeInbox();
    await openCase(repo);
    let dead = false;
    const dying: Repository = { ...repo, transaction: (fn) => (dead ? Promise.reject(new Error("process gone")) : repo.transaction(fn)) };
    await runTick(dying, after(1), async (email) => { const reply = await inbox.send(email); dead = true; return reply; }).catch(() => undefined);
    expect((await read(repo)).emails).toMatchObject([{ status: "queued", attemptCount: 1 }]);
    await runTick(repo, after(1.5), inbox.send);
    expect(inbox.calls).toHaveLength(1);
    await runTick(repo, new Date(after(1).getTime() + LEASE_MS), inbox.send);
    expect(inbox.calls).toHaveLength(2);
    expect(inbox.delivered.size).toBe(1);
    expect((await read(repo)).emails).toMatchObject([{ status: "sent" }]);
  });

  it("sends each alert once with two workers running", async () => {
    const repo = build();
    const inbox = fakeInbox();
    await openCase(repo, "case-1", "sch-a", "stu-a");
    await openCase(repo, "case-2", "sch-b", "stu-b");
    await Promise.all([runTick(repo, after(1), inbox.send), runTick(repo, after(1), inbox.send)]);
    expect(inbox.calls.map((c) => c.to).sort()).toEqual(["first@example.test", "other@example.test"]);
  });

  it("holds no transaction open while sending", async () => {
    const repo = build();
    await openCase(repo);
    // The memory store runs one transaction at a time, so this would never finish if the worker held one.
    const send: SendEmail = async () => { await repo.transaction((db) => db.schools.list()); return { id: null }; };
    expect(await runTick(repo, after(1), send)).toMatchObject({ sent: 1 });
  });
});

describe("outbox", () => {
  it("runs a consumer once per event, and one failing event does not block the rest", async () => {
    const repo = build();
    await repo.transaction(async (db) => {
      for (const type of ["bad", "good", "unheard"]) await emit(db, { schoolId: "sch-a", type });
    });
    const now = after(1);
    const good = vi.fn(async () => {});
    const bad = vi.fn(async () => { throw new Error("consumer broke"); });
    const run = (at: Date) => publishOutbox(repo, "sch-a", at, { good, bad });
    await Promise.all([run(now), run(now)]);
    expect(good).toHaveBeenCalledTimes(1);
    const rows = await repo.transaction((db) => db.outbox.list());
    expect(rows.filter((r) => r.publishedAt).map((r) => r.type).sort()).toEqual(["good", "unheard"]);
    const calls = bad.mock.calls.length;
    await run(now);
    expect(bad).toHaveBeenCalledTimes(calls);
    await run(after(30));
    expect(bad).toHaveBeenCalledTimes(calls + 1);
  });

  it("discards a consumer's writes when it fails", async () => {
    const repo = build();
    await repo.transaction((db) => emit(db, { schoolId: "sch-a", type: "bad" }));
    await publishOutbox(repo, "sch-a", after(1), { bad: async (db) => { await db.streaks.put({ id: "x", count: 1, requestIds: [] }); throw new Error("no"); } });
    expect(await repo.transaction((db) => db.streaks.list())).toEqual([]);
  });
});

describe("housekeeping", () => {
  const inquiry = () => ({
    id: "KS-1", at: start.toISOString(), handedOffAt: null,
    body: { name: "Pat", workEmail: "pat@example.test", role: "principal", school: "North", state: "OH", grades: "6", students: 30 },
  });
  /** Learner and class records of one school at a time, as every real transaction writes them. */
  const inSchool = <T>(repo: Repository, schoolId: string, fn: (db: Database) => Promise<T>) => repo.transaction(async (db) => { await db.scope(schoolId); return fn(db); });
  const room = { id: "c", schoolId: "sch-a", name: "C", grade: 6, period: "1", teacherIds: [], version: 1, joinCode: null, archivedAt: null };

  it("hands an inquiry over once, and leaves it unstamped when unconfigured or failing", async () => {
    const repo = build();
    const inbox = fakeInbox();
    const stamped = async () => (await repo.transaction((db) => db.inquiries.get("KS-1")))!.handedOffAt;
    await repo.transaction((db) => db.inquiries.put(inquiry()));
    await runTick(repo, after(1), inbox.send);
    expect([inbox.calls.length, await stamped()]).toEqual([0, null]);
    vi.stubEnv("INQUIRY_EMAIL", "pilot@example.test");
    await runTick(repo, after(2), failing("temporary"));
    expect(await stamped()).toBeNull();
    await runTick(repo, after(3), inbox.send);
    expect(inbox.calls).toHaveLength(0);
    await runTick(repo, after(8), inbox.send);
    await runTick(repo, after(9), inbox.send);
    expect(inbox.calls).toHaveLength(1);
    expect(inbox.calls[0]).toMatchObject({ to: "pilot@example.test" });
    expect(await stamped()).toBe(after(8).toISOString());
  });

  it("gives up on a refused inquiry at once and on a failing one after some tries, and sends the others", async () => {
    const repo = build();
    const inbox = fakeInbox();
    vi.stubEnv("INQUIRY_EMAIL", "pilot@example.test");
    await repo.transaction((db) => Promise.all([db.inquiries.put(inquiry()), db.inquiries.put({ ...inquiry(), id: "KS-2", at: after(0.1).toISOString() })]));
    const exceptFirst = (kind: "rejected" | "temporary") => vi.fn<SendEmail>(async (email) => {
      if (email.text.includes("KS-1")) throw new EmailError(kind, "test_failure");
      return inbox.send(email);
    });
    const first = async () => (await repo.transaction((db) => db.inquiries.get("KS-1")))!;
    expect(await runTick(repo, after(1), exceptFirst("rejected"))).toMatchObject({ inquiries: 1 });
    expect(await first()).toMatchObject({ handedOffAt: null, body: { name: "Pat", handOff: { gaveUp: true } } });
    await runTick(repo, after(60), inbox.send);
    expect(inbox.calls).toHaveLength(1);

    await repo.transaction((db) => db.inquiries.put(inquiry()));
    const down = exceptFirst("temporary");
    for (let i = 0; i < INQUIRY_ATTEMPTS + 5; i++) await runTick(repo, after(100 + i * 31), down);
    expect(down).toHaveBeenCalledTimes(INQUIRY_ATTEMPTS);
    expect((await first()).body.handOff).toMatchObject({ gaveUp: true, attempts: INQUIRY_ATTEMPTS });
  });

  it("sends alerts before inquiries, which wait while an alert is failing unless they have their own key", async () => {
    const repo = build();
    const inbox = fakeInbox();
    vi.stubEnv("INQUIRY_EMAIL", "pilot@example.test");
    await repo.transaction((db) => db.inquiries.put(inquiry()));
    await openCase(repo);
    const alertsDown: SendEmail = async (email) => {
      if (email.use !== "inquiry") throw new EmailError("temporary", "test_failure");
      return inbox.send(email);
    };
    await runTick(repo, after(1), alertsDown);
    expect(inbox.calls).toHaveLength(0);
    await runTick(repo, after(3), inbox.send);
    expect(inbox.calls.map((e) => e.use ?? "alert")).toEqual(["alert", "inquiry"]);

    await repo.transaction((db) => db.inquiries.put({ ...inquiry(), id: "KS-2" }));
    await openCase(repo, "case-2");
    vi.stubEnv("RESEND_INQUIRY_API_KEY", "other-key");
    await runTick(repo, after(4), alertsDown);
    expect(inbox.calls.map((e) => e.use ?? "alert")).toEqual(["alert", "inquiry", "inquiry"]);
  });

  it("hands an inquiry over once with two workers running", async () => {
    const repo = build();
    const inbox = fakeInbox();
    vi.stubEnv("INQUIRY_EMAIL", "pilot@example.test");
    await repo.transaction((db) => db.inquiries.put(inquiry()));
    const results = await Promise.all([runTick(repo, after(1), inbox.send), runTick(repo, after(1), inbox.send)]);
    expect(inbox.calls).toHaveLength(1);
    expect(results[0].inquiries + results[1].inquiries).toBe(1);
    // The claim is given back, so an inquiry that arrives next does not wait for it.
    await repo.transaction((db) => db.inquiries.put({ ...inquiry(), id: "KS-2" }));
    expect(await runTick(repo, after(2), inbox.send)).toMatchObject({ inquiries: 1 });
  });

  it("expires sign-ins, links and roster files, and keeps a committed import's receipt", async () => {
    const repo = build();
    const past = new Date(start.getTime() - 25 * 3_600_000).toISOString();
    const before = new Date(start.getTime() - 30 * 3_600_000).toISOString();
    const future = after(600).toISOString();
    const preview = { importId: "i", classId: "c", rows: [], summary: { create: 0, update: 0, unchanged: 0, deactivate: 0, error: 0 } };
    const staged = { schoolId: "sch-a", classId: "c", createdBy: "", csv: "id,name", preview, committed: null };
    await inSchool(repo, "sch-a", async (db) => {
      await db.classes.put(room);
      await db.authSessions.put({ id: "old", userId: "stu-a", method: "demo", createdAt: before, expiresAt: past });
      await db.authSessions.put({ id: "new", userId: "stu-a", method: "demo", createdAt: past, expiresAt: future });
      await db.accountTokens.put({ id: "old", userId: "stu-a", purpose: "invite", createdBy: null, createdAt: before, expiresAt: past, usedAt: null });
      await db.imports.put({ ...staged, id: "abandoned", createdAt: past });
      await db.imports.put({ ...staged, id: "committed", createdAt: past, committed: { created: 1, updated: 0, deactivated: 0 } });
      await db.imports.put({ ...staged, id: "fresh", createdAt: start.toISOString() });
    });
    expect(await runTick(repo, after(1))).toMatchObject({ expired: 4 });
    await repo.transaction(async (db) => {
      expect((await db.authSessions.list()).map((s) => s.id)).toEqual(["new"]);
      expect(await db.accountTokens.list()).toEqual([]);
      expect((await db.imports.list()).map((i) => [i.id, i.csv])).toEqual([["committed", ""], ["fresh", "id,name"]]);
    });
    expect(await runTick(repo, after(2))).toMatchObject({ expired: 0 });
  });

  it("opens one due follow-up per enrolled learner, once", async () => {
    const { release } = await import("@/server/curriculum/release");
    const [one, two] = release.skills;
    const repo = build();
    const due = new Date(start.getTime() - 60_000).toISOString();
    const validated = (studentId: string, skillId: string) => ({
      id: `${studentId}:${skillId}`, studentId, skillId, status: "validated" as const, validatedAt: due, retentionDueAt: due, retentionClosesAt: null, retainedAt: null, lastScore: "5/5", failedChecks: 0,
    });
    await inSchool(repo, "sch-a", async (db) => {
      await db.classes.put(room);
      await db.enrollments.put({ id: "e", classId: "c", studentId: "stu-a", startedAt: due, endedAt: null });
      await db.skillStates.put(validated("stu-a", one.id));
      await db.skillStates.put(validated("stu-a", two.id));
    });
    // Due, but not in any class.
    await inSchool(repo, "sch-b", (db) => db.skillStates.put(validated("stu-b", one.id)));
    const results = await Promise.all([runTick(repo, after(1)), runTick(repo, after(1))]);
    expect(results[0].retention + results[1].retention).toBe(1);
    await runTick(repo, after(2));
    const sessions = await repo.transaction((db) => db.sessions.list());
    expect(sessions).toMatchObject([{ studentId: "stu-a", kind: "retention", phase: "retention", closed: false }]);
  });
});
