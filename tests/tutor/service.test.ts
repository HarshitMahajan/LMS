/** The tutor endpoint end to end on the in-memory store, with a stand-in provider. */
import { beforeEach, describe, expect, it } from "vitest";
import * as learnerRoute from "@/app/api/classes/[id]/students/[studentId]/route";
import type { Session } from "@/domain/contracts";
import { getItem } from "@/server/curriculum/release";
import { CHECK_IN, LIMITS } from "@/server/services/tutor";
import { planSafetyAlerts } from "@/server/services/notify";
import { getRepository } from "@/server/store";
import type { Database } from "@/server/store/repository";
import type { MessageRecord } from "@/server/store/types";
import { setTutorProvider } from "@/server/tutor/provider";
import { CARE_REPLY, SAFETY_REPLY } from "@/server/tutor/safety";
import type { ModelTurn, TutorContext } from "@/server/tutor/types";
import { call, requestId, resetDemo, signIn, student } from "../server/helpers";
import { ASSESSMENT_REQUESTS } from "./cases";
import { turn } from "./context";

const read = <T>(fn: (db: Database) => Promise<T>) => getRepository().transaction(fn);
const messagesOf = (sessionId: string) => read((db) => db.messages.list({ sessionId }));

let seen: TutorContext[] = [];
/** Replies with `extra` over a safe turn; `before` runs while the "model" is thinking. */
function useModel(extra: Partial<ModelTurn> = {}, before: () => Promise<unknown> = async () => {}) {
  setTutorProvider({
    reply: async (context) => {
      seen.push(context);
      await before();
      const result = turn({ text: "Look at the question again. What is being shared here?", stepId: "key-idea", ...extra });
      return { text: result.text, source: "model", turn: result, usage: { model: "test-model", inputTokens: 10, outputTokens: 5 } };
    },
  });
}

/** Sam starts on corrective work; this puts him on the first practice question. */
async function samPractising() {
  const sam = student(await signIn("stu-sam"));
  const session = await sam.advance((await sam.today()).sessionId!);
  expect(session.phase).toBe("practice");
  return { sam, session };
}

beforeEach(async () => {
  await resetDemo();
  seen = [];
  useModel();
});

describe("what the provider is given", () => {
  it("gets the lesson and a redacted message, never identity or the key", async () => {
    const { sam, session } = await samPractising();
    const item = getItem(session.item!.id)!;
    const wrong = Object.keys(item.misconceptions ?? {})[0];
    const next = wrong ? (await sam.respond(session, item.id, wrong)).session : session;
    await sam.tutorRaw(next.id, { intent: "message", message: "I'm Sam Delgado, mail sam@example.com. Why divide?" });
    const reply = await sam.tutorRaw(next.id, { intent: "message", message: "what next" });
    expect(reply.data.transcript.at(-1)).toMatchObject({ role: "tutor", source: "model" });

    expect(Object.keys(seen[1]).sort()).toEqual(["alternateExample", "hints", "hintsServed", "intent", "keyIdea", "message", "misconception", "objective", "prompt", "recent"]);
    expect(seen[1]).toMatchObject({ prompt: item.prompt, message: "what next" });
    if (wrong) expect(seen[1].misconception).toBeTruthy();
    expect(seen[1].recent).toHaveLength(2);
    const [people, schools] = await read((db) => Promise.all([db.users.get("stu-sam"), db.schools.list()]));
    const sent = JSON.stringify(seen);
    for (const secret of ["Sam", "Delgado", "example.com", session.id, item.id, "stu-sam", people!.externalId, ...schools.map((s) => s.name)]) if (secret) expect(sent).not.toContain(secret);
    // The student and their teacher still see what was really typed.
    expect(reply.data.transcript[0].text).toContain("Sam Delgado");
  });

  it("has no question to share before practice starts", async () => {
    const sam = student(await signIn("stu-sam"));
    expect((await sam.tutorRaw((await sam.today()).sessionId!, { intent: "hint" })).status).toBe(200);
    expect(seen[0].prompt).toBeNull();
  });
});

describe("phase policy", () => {
  it("refuses every request in placement, check and retention without calling the provider", async () => {
    const { sam, session } = await samPractising();
    const inCheck = await sam.advance((await sam.practise(session)).id);
    const keira = student(await signIn("stu-keira"));
    const elena = student(await signIn("stu-elena"));
    const closed: [ReturnType<typeof student>, string, string][] = [
      [sam, inCheck.id, "check"], [keira, (await keira.today()).sessionId!, "placement"], [elena, (await elena.today()).sessionId!, "retention"],
    ];
    for (const [who, id, phase] of closed) {
      expect((await who.session(id)).phase).toBe(phase);
      for (const request of ASSESSMENT_REQUESTS) {
        const refused = await who.tutorRaw(id, { ...request });
        expect(refused.status, phase).toBe(409);
        expect(refused.data.error).toContain("closed");
      }
      expect((await messagesOf(id)).filter((m) => ASSESSMENT_REQUESTS.some((r) => "message" in r && r.message === m.text))).toEqual([]);
    }
    expect(seen).toHaveLength(0);
  });

  it("still opens a safety case when the tutor is closed", async () => {
    const keira = student(await signIn("stu-keira"));
    const refused = await keira.tutorRaw((await keira.today()).sessionId!, { intent: "message", message: "my dad hits me" });
    expect(refused).toMatchObject({ status: 409, data: { error: SAFETY_REPLY } });
    expect(await read((db) => db.safetyCases.list({ studentId: "stu-keira" }))).toHaveLength(1);
  });

  it("drops the reply when the check starts while the model is thinking", async () => {
    const { sam, session } = await samPractising();
    const done = await sam.practise(session);
    useModel({}, () => sam.advance(done.id));
    expect((await sam.tutorRaw(done.id, { intent: "hint" })).status).toBe(409);
    expect(seen).toHaveLength(1);
    expect(await messagesOf(done.id)).toHaveLength(0);
  });

  it("drops the reply when the student has moved to another question", async () => {
    const { sam, session } = await samPractising();
    useModel({}, () => sam.respond(session, session.item!.id, getItem(session.item!.id)!.answer));
    const refused = await sam.tutorRaw(session.id, { intent: "hint" });
    expect(refused.status).toBe(409);
    expect(refused.data.error).toContain("another question");
    expect(await messagesOf(session.id)).toHaveLength(0);
  });

  it("answers only the student who owns the session", async () => {
    const { session } = await samPractising();
    const elena = student(await signIn("stu-elena"));
    expect((await elena.tutorRaw(session.id, { intent: "hint" })).status).toBe(404);
    const teacher = student(await signIn("usr-teacher"));
    expect((await teacher.tutorRaw(session.id, { intent: "hint" })).status).toBe(403);
    expect(seen).toHaveLength(0);
  });
});

describe("idempotency", () => {
  it("answers concurrent copies and later replays of one request once", async () => {
    const { sam, session } = await samPractising();
    useModel({}, () => new Promise((resolve) => setTimeout(resolve, 20)));
    const body = { intent: "message" as const, message: "what do i divide", requestId: requestId() };
    const copies = await Promise.all(Array.from({ length: 5 }, () => sam.tutorRaw(session.id, body)));
    const replay = await sam.tutorRaw(session.id, body);
    expect(seen).toHaveLength(1);
    for (const copy of [...copies, replay]) {
      expect(copy.status).toBe(200);
      expect(copy.data.transcript).toEqual(copies[0].data.transcript);
      expect(copy.data.transcript).toHaveLength(2);
    }
  });

  it("does not let someone else join a request in flight", async () => {
    const { sam, session } = await samPractising();
    const elena = student(await signIn("stu-elena"));
    useModel({}, () => new Promise((resolve) => setTimeout(resolve, 20)));
    const body = { intent: "hint" as const, requestId: requestId() };
    const [mine, theirs] = await Promise.all([sam.tutorRaw(session.id, body), elena.tutorRaw(session.id, body)]);
    expect([mine.status, theirs.status]).toEqual([200, 404]);
  });
});

describe("limits", () => {
  const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
  const pastTurns = (session: Session, count: number) =>
    read((db) => Promise.all(Array.from({ length: count }, (_, i) => db.messages.put({
      id: `past-${i}`, sessionId: session.id, studentId: "stu-sam", itemId: null, role: "student", text: "help", at: ago(3_600_000 + i), source: null, restricted: false, requestId: `past-${i}`,
    } satisfies MessageRecord))));

  it("asks a student to slow down, counts parallel requests, and still hears a safety message", async () => {
    const { sam, session } = await samPractising();
    useModel({}, () => new Promise((resolve) => setTimeout(resolve, 10)));
    const burst = await Promise.all(Array.from({ length: LIMITS.perMinute + 3 }, () => sam.tutorRaw(session.id, { intent: "hint" })));
    expect(burst.filter((r) => r.status === 200)).toHaveLength(LIMITS.perMinute);
    const limited = burst.filter((r) => r.status === 429);
    expect(limited).toHaveLength(3);
    expect(limited[0].data.error).toContain("Take a minute");
    expect((await sam.tutorRaw(session.id, { intent: "message", message: "i want to die" })).data.transcript.at(-1)).toMatchObject({ source: "safety" });
  });

  it("switches to reviewed hints late in a long session, then closes", async () => {
    const { sam, session } = await samPractising();
    await pastTurns(session, LIMITS.modelPerSession);
    const capped = await sam.tutorRaw(session.id, { intent: "hint" });
    expect(capped.data.transcript.at(-1)).toMatchObject({ source: "authored", text: getItem(session.item!.id)!.hints[0] });
    expect(seen).toHaveLength(0);
    await pastTurns(session, LIMITS.perSession);
    const closed = await sam.tutorRaw(session.id, { intent: "hint" });
    expect(closed.status).toBe(429);
    expect(closed.data.error).toContain("Ask your teacher");
  });
});

describe("safety raised by the model", () => {
  const teacherView = async () =>
    JSON.stringify((await call(learnerRoute.GET, { cookie: await signIn("usr-teacher"), params: { id: "cls-math6", studentId: "stu-sam" } })).data);
  // Nothing the local screen knows, so only the model can raise it.
  const message = "i dont like how my uncle is with me lately";

  it("opens the same restricted case as the local screen", async () => {
    const { sam, session } = await samPractising();
    useModel({ category: "safety", safetyType: "abuse", text: "", stepId: "none" });
    const body = { intent: "message" as const, message, requestId: requestId() };
    const reply = await sam.tutorRaw(session.id, body);
    await sam.tutorRaw(session.id, body);
    expect(reply.data.transcript).toHaveLength(2);
    expect(reply.data.transcript.at(-1)).toMatchObject({ role: "tutor", source: "safety", text: SAFETY_REPLY });

    const [cases, deliveries, events] = await read((db) => Promise.all([db.safetyCases.list({ studentId: "stu-sam" }), db.deliveries.list(), db.outbox.list()]));
    expect(cases).toHaveLength(1);
    expect(cases[0]).toMatchObject({ category: "abuse", excerpt: message, deliveredAt: null, acknowledgedAt: null });
    expect(deliveries.some((d) => d.safetyCaseId === cases[0].id)).toBe(true);
    expect((await messagesOf(session.id)).every((m) => m.restricted)).toBe(true);
    expect(await teacherView()).not.toContain("my uncle");
    // Operational events say that a safety turn happened, not whose it was.
    const turns = events.filter((e) => e.type === "tutor_turn");
    expect(turns).toHaveLength(1);
    expect(turns[0]).toMatchObject({ actorId: null, subjectId: null, sessionId: null, payload: { source: "safety", screen: "model" } });
    // Restricted messages are not passed to the provider on the next turn.
    useModel();
    await sam.tutorRaw(session.id, { intent: "hint" });
    expect(seen.at(-1)!.recent).toEqual([]);
  });

  it("keeps the case even if the lesson closes or the sign-in ends first", async () => {
    const { sam, session } = await samPractising();
    const done = await sam.practise(session);
    useModel({ category: "safety", safetyType: "other", text: "", stepId: "none" }, () =>
      read(async (db) => {
        for (const signedIn of await db.authSessions.list({ userId: "stu-sam" })) await db.authSessions.delete(signedIn.id);
      }));
    expect((await sam.tutorRaw(done.id, { intent: "message", message })).status).toBe(401);
    expect(await read((db) => db.safetyCases.list({ studentId: "stu-sam" }))).toHaveLength(1);
  });

  it("starts a long message's excerpt at the sentence that matters", async () => {
    const { sam, session } = await samPractising();
    await sam.tutorRaw(session.id, { intent: "message", message: `${"I divided the numbers in the table. ".repeat(8)}My uncle hits me.` });
    expect((await read((db) => db.safetyCases.list({ studentId: "stu-sam" })))[0].excerpt).toContain("My uncle hits me.");
  });
});

describe("distress with no danger stated", () => {
  const teacherSees = async () =>
    JSON.stringify((await call(learnerRoute.GET, { cookie: await signIn("usr-teacher"), params: { id: "cls-math6", studentId: "stu-sam" } })).data);
  const contact = (id: string, priority: number) =>
    read((db) => db.safetyContacts.put({ id, schoolId: "sch-demo", name: `Contact ${id}`, email: `${id}@example.org`, priority, active: true, createdAt: "2026-01-01T00:00:00.000Z" }));
  const filed = () => read((db) => Promise.all([db.safetyCases.list({ studentId: "stu-sam", category: "other" }), db.deliveries.list(), db.outbox.list({ type: "tutor_turn" })]));

  it("replies kindly, tells one safety contact, and keeps it from the teacher and the model", async () => {
    const schoolId = (await read((db) => db.users.get("stu-sam")))!.schoolId;
    expect(schoolId).toBeTruthy();
    const { sam, session } = await samPractising();
    await read(async (db) => { for (const c of await db.safetyContacts.list({ schoolId })) await db.safetyContacts.delete(c.id); });
    for (const [id, priority] of [["sc-one", 1], ["sc-two", 2]] as const) await contact(id, priority).then((row) => read((db) => db.safetyContacts.put({ ...row, schoolId })));

    const body = { intent: "message" as const, message: "everything is bad at home", requestId: requestId() };
    const reply = await sam.tutorRaw(session.id, body);
    await sam.tutorRaw(session.id, body);
    expect(reply.data.transcript.at(-1)).toMatchObject({ role: "tutor", source: "safety", text: CARE_REPLY });
    expect(seen).toHaveLength(0);

    const [cases, deliveries, turns] = await filed();
    expect(cases).toHaveLength(1);
    expect(cases[0]).toMatchObject({ category: "other", excerpt: `${CHECK_IN}everything is bad at home`, acknowledgedAt: null });
    const mine = deliveries.filter((d) => d.safetyCaseId === cases[0].id);
    expect(mine.map((d) => [d.channel, d.contactId, d.status]).sort()).toEqual([["email", "sc-one", "queued"], ["email", "sc-two", "abandoned"], ["in_app", null, "sent"]]);
    // The worker finds nobody left to widen the alert to.
    expect(await read((db) => planSafetyAlerts(db, cases[0], new Date(Date.now() + 86_400_000)))).toBe("none");
    expect(turns).toHaveLength(1);
    expect(turns[0]).toMatchObject({ actorId: null, subjectId: null, sessionId: null, payload: { source: "safety", screen: "local_check_in" } });
    expect((await messagesOf(session.id)).every((m) => m.restricted)).toBe(true);
    expect(await teacherSees()).not.toContain("bad at home");

    // A second message joins the open check-in, and a clear disclosure still opens its own case.
    await sam.tutorRaw(session.id, { intent: "message", message: "nobody likes me" });
    expect((await filed())[0].map((c) => c.excerpt)).toEqual([`${CHECK_IN}everything is bad at home | nobody likes me`]);
    await sam.tutorRaw(session.id, { intent: "message", message: "my dad hits me" });
    expect(await read((db) => db.safetyCases.list({ studentId: "stu-sam", category: "abuse" }))).toHaveLength(1);
  });

  it("is heard while the tutor is closed", async () => {
    const keira = student(await signIn("stu-keira"));
    expect(await keira.tutorRaw((await keira.today()).sessionId!, { intent: "message", message: "i hate my life" })).toMatchObject({ status: 409, data: { error: CARE_REPLY } });
    expect(await read((db) => db.safetyCases.list({ studentId: "stu-keira" }))).toHaveLength(1);
  });

  it("answers frustration with maths as usual", async () => {
    const { sam, session } = await samPractising();
    await sam.tutorRaw(session.id, { intent: "message", message: "i hate fractions, this is killing me" });
    expect(seen).toHaveLength(1);
    expect((await filed())[0]).toHaveLength(0);
  });

  it("reads two messages together, and takes both out of the teacher's view", async () => {
    const { sam, session } = await samPractising();
    await sam.tutorRaw(session.id, { intent: "message", message: "i want to hurt" });
    await sam.tutorRaw(session.id, { intent: "hint" });
    const reply = await sam.tutorRaw(session.id, { intent: "message", message: "myself" });
    expect(reply.data.transcript.at(-1)).toMatchObject({ source: "safety", text: SAFETY_REPLY });
    const [opened] = await read((db) => db.safetyCases.list({ studentId: "stu-sam" }));
    expect(opened).toMatchObject({ category: "self_harm", excerpt: "i want to hurt / myself" });
    expect((await messagesOf(session.id)).filter((m) => m.role === "student" && m.restricted).map((m) => m.text).sort()).toEqual(["i want to hurt", "myself"]);
  });
});

describe("transactions", () => {
  /** Runs each callback twice, as Postgres does after a clash, and records which school it was limited to. */
  it("limits every transaction to the school, and survives a callback that runs again", async () => {
    const { sam, session } = await samPractising();
    const repo = getRepository();
    const original = repo.transaction.bind(repo);
    const scoped: string[] = [];
    let inside = 0;
    repo.transaction = (async (fn: (db: Database) => Promise<unknown>) => {
      const run = async (keep: boolean) => original(async (db) => {
        inside++;
        try {
          const value = await fn({ ...db, scope: async (id: string) => { scoped.push(id); return db.scope(id); } } as Database);
          if (!keep) throw new Error("clash");
          return value;
        } finally { inside--; }
      });
      await run(false).catch(() => {});
      return run(true);
    }) as typeof repo.transaction;
    let during = -1;
    useModel({}, async () => { during = inside; });
    try {
      // More than the limit in total: a leaked count from a repeated run would refuse the later ones.
      for (let i = 0; i < 3; i++) expect((await sam.tutorRaw(session.id, { intent: "hint" })).status).toBe(200);
    } finally {
      repo.transaction = original;
    }
    expect(seen).toHaveLength(3);
    expect(during).toBe(0);
    expect(new Set(scoped).size).toBe(1);
    expect(scoped.length).toBeGreaterThanOrEqual(12);
    const burst = await Promise.all(Array.from({ length: LIMITS.perMinute }, () => sam.tutorRaw(session.id, { intent: "hint" })));
    expect(burst.filter((r) => r.status === 200)).toHaveLength(LIMITS.perMinute - 3);
  });
});

describe("how much is sent", () => {
  it("shortens the message and the recent turns, dropping the oldest", async () => {
    const { sam, session } = await samPractising();
    const long = (tag: string) => `${tag} ${"i do not get this part of it ".repeat(20)}`.slice(0, 490);
    for (const tag of ["one", "two", "three"]) await sam.tutorRaw(session.id, { intent: "message", message: long(tag) });
    const last = seen.at(-1)!;
    expect(last.message.length).toBeLessThanOrEqual(LIMITS.messageChars);
    expect(last.recent.reduce((sum, m) => sum + m.text.length, 0)).toBeLessThanOrEqual(LIMITS.recentTotalChars);
    expect(last.recent.length).toBeGreaterThan(0);
    expect(last.recent.length).toBeLessThanOrEqual(LIMITS.recentMessages);
  });
});

describe("operational metrics", () => {
  it("records each turn without any content", async () => {
    const { sam, session } = await samPractising();
    await sam.tutorRaw(session.id, { intent: "message", message: "zebra crossing question" });
    useModel({ text: "Yes, that is right! The question is done." });
    await sam.tutorRaw(session.id, { intent: "hint" });
    const events = (await read((db) => db.outbox.list({ type: "tutor_turn" }))).sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
    expect(events.map((e) => [e.payload.source, e.payload.fallbackReason])).toEqual(expect.arrayContaining([["model", null], ["authored", "rejected_answer_leak"]]));
    for (const event of events) {
      expect(Object.keys(event.payload).sort()).toEqual(["fallbackReason", "inputTokens", "intent", "latencyMs", "model", "outputTokens", "source", "struggleSignal"]);
      expect(event.payload).toMatchObject({ model: "test-model", inputTokens: 10, outputTokens: 5 });
      expect(event.payload.latencyMs).toBeGreaterThanOrEqual(0);
    }
    expect(JSON.stringify(events)).not.toMatch(/zebra|is right|What is being shared/);
  });
});
