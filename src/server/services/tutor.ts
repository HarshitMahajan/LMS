import { createHash } from "node:crypto";
import type { z } from "zod";
import type { Session, tutorBody } from "@/domain/contracts";
import type { Item, Skill } from "@/domain/curriculum";
import type { SafetyCategory } from "@/domain/enums";
import { authenticate } from "../auth";
import { refreshCurriculum } from "../curriculum/registry";
import { getItem, getSkill, release, skillItems } from "../curriculum/release";
import { HttpError } from "../errors";
import { getRepository } from "../store";
import type { Database, Repository } from "../store/repository";
import type { MessageRecord, OutboxRecord, SafetyRecord, SessionRecord, UserRecord } from "../store/types";
import { statesAnswer } from "../tutor/guard";
import { authoredTurn, tutorTurn, type TurnMetrics, type TutorContext } from "../tutor/provider";
import { redact } from "../tutor/redact";
import { CARE_REPLY, SAFETY_REPLY, classifyConcern, classifyMessage, screenMessage } from "../tutor/safety";
import { newId, nowIso } from "../util";
import { addEvent, audit, bumpClass, school, skillTitle } from "./common";
import { ownSession, toSession } from "./learning";
import { SAFETY_TEMPLATE, activeContacts, queueSafetyAlerts, repeatSafetyAlerts } from "./notify";
import { emit } from "./outbox";
import { touchPresence } from "./presence";
import { CASE_CHARS, CHECK_IN, entriesOf, higher, isCheckIn, isSerious, oneLine, withEntry } from "./safety-excerpt";

export { CHECK_IN };

export const LIMITS = {
  /** Tutor turns one student may take in any minute, across sessions. */
  perMinute: 8,
  /** Tutor turns in one session. */
  perSession: 40,
  /** After this many turns in a session the reviewed hints answer without calling a model. */
  modelPerSession: 25,
  recentMessages: 4,
  recentChars: 200,
  /** All recent messages together; the oldest are left out first. */
  recentTotalChars: 500,
  /** The student's own message, as sent to the model. */
  messageChars: 400,
  /** A message can complete the one before it only if it follows this soon. */
  joinWithinMs: 10 * 60_000,
} as const;

const CLOSED = "The tutor is closed during placement, checks and results.";
const SLOW_DOWN = "You are asking quickly. Take a minute to try the last hint, then ask again.";
const USED_UP = "You have used all the tutor turns for this lesson. Ask your teacher for help.";
const MOVED_ON = "You moved on to another question while the tutor was replying. Ask again if you still need help.";

type Body = z.infer<typeof tutorBody>;

const tutorOpen = (record: SessionRecord) => !record.closed && ["instruction", "practice", "corrective"].includes(record.phase);

/** The practice item help is about: the current one, or the first of the sequence before practice starts. */
const helpItem = (record: SessionRecord) =>
  getItem(record.itemIds[record.phase === "practice" ? Math.min(record.index, record.itemIds.length - 1) : 0], record.releaseId) ?? skillItems(record.skillId!, "practice")[0];

/** A reviewed example that does not happen to state this item's answer. Some authored examples do. */
export function exampleFor(item: Item, skill: Skill): string | null {
  const { problem, steps } = skill.lesson.workedExample;
  const candidates = [item, ...skillItems(skill.id, "practice")].flatMap((i) => i.alternateExample ?? []);
  return [...candidates, `${problem} ${steps.join(" ")}`].find((text) => !statesAnswer(item, text)) ?? null;
}

/** Ids derived from the request, so two copies of one request racing on different servers write the same rows. */
const requestKey = (prefix: string, record: SessionRecord, requestId: string, part = "") =>
  `${prefix}_${createHash("sha256").update(JSON.stringify([record.id, requestId, part])).digest("hex").slice(0, 24)}`;

/** The student's line and the reply to it. */
async function addTurn(
  db: Database, record: SessionRecord, requestId: string, itemId: string | null, asked: string, reply: Pick<MessageRecord, "text" | "source">, restricted: boolean,
) {
  const now = Date.now();
  const row = (role: MessageRecord["role"], text: string, source: MessageRecord["source"], offset: number): MessageRecord => ({
    id: requestKey("msg", record, requestId, role), sessionId: record.id, studentId: record.studentId, itemId, role, text, source, restricted, requestId,
    at: new Date(now + offset).toISOString(),
  });
  await Promise.all([db.messages.put(row("student", asked, null, 0)), db.messages.put(row("tutor", reply.text, reply.source, 1))]);
}

const currentItemId = (record: SessionRecord) => (record.skillId ? record.itemIds[record.index] ?? null : null);

const HINT_BUTTON = "Can I have a hint?";
const EXAMPLE_BUTTON = "Show me a different example.";

/** What the student typed just before this message, if it is recent and not already with safety staff. */
const previousTyped = (messages: MessageRecord[]) =>
  messages
    .filter((m) => m.role === "student" && m.text !== HINT_BUTTON && m.text !== EXAMPLE_BUTTON)
    .sort((a, b) => a.at.localeCompare(b.at))
    .filter((m, i, all) => i === all.length - 1 && !m.restricted && Date.parse(m.at) > Date.now() - LIMITS.joinWithinMs)[0] ?? null;

/** The last few turns that fit the total, oldest first. */
function recentWithin(turns: TutorContext["recent"]): TutorContext["recent"] {
  let left: number = LIMITS.recentTotalChars;
  const kept: TutorContext["recent"] = [];
  for (const turn of [...turns].reverse()) {
    left -= turn.text.length;
    if (left < 0) break;
    kept.unshift(turn);
  }
  return kept;
}

/** The part of a long message that raised the concern, so the adult sees it first. */
function excerptOf(text: string) {
  if (text.length <= 200) return text;
  return (text.split(/(?<=[.!?])\s+/).find((sentence) => classifyMessage(sentence) ?? classifyConcern(sentence)) ?? text).slice(0, 200);
}

const openCases = async (db: Database, studentId: string) =>
  (await db.safetyCases.list({ studentId, acknowledgedAt: null })).sort((a, b) => b.openedAt.localeCompare(a.openedAt));

/**
 * Adds a message to the case that is already waiting for this student, so one person cannot fill the queue. False when there is
 * none, or it is full. Whoever was alerted is told again only when the message is of a serious kind the case did not have yet.
 */
async function joinOpenCase(db: Database, user: UserRecord, category: SafetyCategory, text: string): Promise<boolean> {
  const open = (await openCases(db, user.id)).find((c) => !isCheckIn(c));
  const excerpt = open && withEntry(open, { at: nowIso(), category, text });
  if (!open || !excerpt) return false;
  const isNew = isSerious(category) && ![open.category, ...entriesOf(open).map((e) => e.category)].includes(category);
  const next = await db.safetyCases.put({ ...open, excerpt, category: higher(open.category, category) });
  await audit(db, null, user.schoolId, "safety.case_updated", `Safety case ${open.id}`);
  if (isNew) await repeatSafetyAlerts(db, next);
  return true;
}

/** One path for every safety hit, whether the local screen or the model raised it: approved copy, restricted messages, a minimal case, alerts. */
async function escalate(db: Database, user: UserRecord, record: SessionRecord, category: SafetyCategory, body: Body, screen: "local" | "model" | "output", metrics?: TurnMetrics, earlier: MessageRecord | null = null) {
  const text = body.message!.trim();
  // Another copy of this request was here first.
  if ((await db.messages.list({ sessionId: record.id, requestId: body.requestId })).length) return;
  const id = requestKey("case", record, body.requestId);
  await addTurn(db, record, body.requestId, currentItemId(record), text, { text: SAFETY_REPLY, source: "safety" }, true);
  await restrictEarlier(db, earlier);
  // Counted without the student or session: who it was belongs only to the restricted case.
  await emit(db, { schoolId: user.schoolId, type: "tutor_turn", payload: { source: "safety", screen, ...measured(metrics) } });
  const excerpt = oneLine(excerptWith(earlier, text));
  if (await joinOpenCase(db, user, category, excerpt)) return;
  // Delivery is recorded by the worker once an alert has really gone out.
  const opened: SafetyRecord = {
    id, schoolId: user.schoolId, category, studentId: user.id, excerpt, openedAt: nowIso(),
    deliveredAt: null, acknowledgedAt: null, acknowledgedBy: null, disposition: null,
  };
  await db.safetyCases.put(opened);
  await queueSafetyAlerts(db, opened);
  await audit(db, null, user.schoolId, "safety.case_opened", `Safety case ${id}`);
  // The worker repeats the alert plan from this event if anything above was cut short.
  await emit(db, { schoolId: user.schoolId, type: "safety_case_opened", payload: { caseId: id } });
}

/** When two messages only mean something together, the first is part of what was told, so it leaves the teacher's view too. */
const restrictEarlier = async (db: Database, earlier: MessageRecord | null) => {
  if (earlier) await db.messages.put({ ...earlier, restricted: true });
};
const excerptWith = (earlier: MessageRecord | null, text: string) => (earlier ? `${earlier.text.slice(-90)} / ${text.slice(0, 107)}` : excerptOf(text));

const CHECK_IN_HELD = "Not used for a check-in request. Only the first contact is alerted.";

/**
 * Distress without a stated danger. The safety queue is the only place just safety staff can see, so it goes there as "other",
 * marked as a check-in. The first contact is told once. The others are held, because the worker would otherwise
 * alert one more person every few minutes. Later messages join what is already open, a case or a check-in. A clear disclosure never
 * joins a check-in: it opens a case, which alerts everyone in turn.
 */
async function requestCheckIn(db: Database, user: UserRecord, record: SessionRecord, body: Body, earlier: MessageRecord | null) {
  const text = body.message!.trim();
  await addTurn(db, record, body.requestId, currentItemId(record), text, { text: CARE_REPLY, source: "safety" }, true);
  await restrictEarlier(db, earlier);
  await emit(db, { schoolId: user.schoolId, type: "tutor_turn", payload: { source: "safety", screen: "local_check_in" } });
  const said = oneLine(excerptWith(earlier, text));
  if (await joinOpenCase(db, user, "other", said)) return;
  const open = (await openCases(db, user.id)).find((c) => isCheckIn(c) && c.excerpt.length + said.length + 3 <= CASE_CHARS);
  if (open) await db.safetyCases.put({ ...open, excerpt: `${open.excerpt} | ${said}` });
  else {
    const id = requestKey("case", record, body.requestId);
    const opened: SafetyRecord = {
      id, schoolId: user.schoolId, category: "other", studentId: user.id, excerpt: CHECK_IN + said, openedAt: nowIso(),
      deliveredAt: null, acknowledgedAt: null, acknowledgedBy: null, disposition: null,
    };
    await db.safetyCases.put(opened);
    await queueSafetyAlerts(db, opened);
    const [contacts, alerts] = await Promise.all([db.safetyContacts.list({ schoolId: user.schoolId }), db.deliveries.list({ safetyCaseId: id })]);
    await Promise.all(activeContacts(contacts).filter((c) => !alerts.some((d) => d.contactId === c.id)).map((c) => db.deliveries.put({
      id: newId("dlv"), schoolId: user.schoolId, safetyCaseId: id, contactId: c.id, channel: "email", template: SAFETY_TEMPLATE, status: "abandoned",
      dedupeKey: `safety:${id}:email:${c.id}`, attemptCount: 0, nextAttemptAt: null, sentAt: null, lastError: CHECK_IN_HELD, createdAt: nowIso(),
    })));
    await audit(db, null, user.schoolId, "safety.check_in_requested", `Safety case ${id}`);
  }
}

const measured = (m?: TurnMetrics): OutboxRecord["payload"] =>
  m ? { fallbackReason: m.fallbackReason, latencyMs: m.latencyMs, model: m.model, inputTokens: m.inputTokens, outputTokens: m.outputTokens } : {};

/** Turns being answered now, per student, so parallel requests cannot slip under the per-minute limit. */
const answering = new Map<string, number>();
/** Requests being answered now. A concurrent copy waits for the first instead of asking the model again. */
const inFlight = new Map<string, Promise<Session>>();

export function tutor(token: string | null, sessionId: string, body: Body): Promise<Session> {
  // The token is part of the key: nobody can join another person's request.
  const key = JSON.stringify([token, sessionId, body.requestId]);
  const running = inFlight.get(key);
  if (running) return running;
  const turn = answer(token, sessionId, body).finally(() => inFlight.delete(key));
  inFlight.set(key, turn);
  return turn;
}

async function answer(token: string | null, sessionId: string, body: Body): Promise<Session> {
  const repo = getRepository();
  await refreshCurriculum(repo);
  // The student whose count this request is part of. Kept out here because a transaction can run again from the start.
  const held: { by: string | null } = { by: null };
  try {
    return await answerHeld(repo, token, sessionId, body, held);
  } finally {
    if (held.by) {
      const left = (answering.get(held.by) ?? 1) - 1;
      if (left > 0) answering.set(held.by, left);
      else answering.delete(held.by);
    }
  }
}

async function answerHeld(repo: Repository, token: string | null, sessionId: string, body: Body, held: { by: string | null }): Promise<Session> {
  const prepared = await repo.transaction(async (db) => {
    const user = await authenticate(db, token, ["student"]);
    await db.scope(user.schoolId);
    const record = await ownSession(db, user, sessionId);
    const messages = await db.messages.list({ sessionId });
    // A repeat gets the approved reply again, but not what the student wrote: it may come from someone else at the same computer.
    if (messages.some((m) => m.requestId === body.requestId)) return { done: await toSession(db, record, { requestId: body.requestId, own: false }) };

    // Safety comes before every limit and phase rule.
    const previous = previousTyped(messages);
    const screened = body.message ? screenMessage(body.message, previous?.text) : null;
    if (screened) {
      const earlier = screened.joined ? previous : null;
      if (screened.tier === "case") await escalate(db, user, record, screened.category, body, "local", undefined, earlier);
      else await requestCheckIn(db, user, record, body, earlier);
      // This is committed even when the lesson is closed; the refusal is raised afterwards.
      return tutorOpen(record) ? { done: await toSession(db, record, { requestId: body.requestId, own: true }) } : { refusal: screened.tier === "case" ? SAFETY_REPLY : CARE_REPLY };
    }
    if (!tutorOpen(record)) throw new HttpError(409, CLOSED);
    if (body.intent === "message" && !body.message?.trim()) throw new HttpError(400, "Type a message first.");

    const turns = messages.filter((m) => m.role === "student").length;
    if (turns >= LIMITS.perSession) throw new HttpError(429, USED_UP);
    const skill = getSkill(record.skillId!, record.releaseId)!;
    const item = helpItem(record);
    const [asked, responses, place] = await Promise.all([
      db.messages.list({ studentId: user.id, role: "student" }), db.responses.list({ sessionId, itemId: item.id }), school(db, user.schoolId),
    ]);
    const minuteAgo = new Date(Date.now() - 60_000).toISOString();
    const others = (answering.get(user.id) ?? 0) - (held.by ? 1 : 0);
    if (asked.filter((m) => m.at > minuteAgo).length + others >= LIMITS.perMinute) throw new HttpError(429, SLOW_DOWN);

    const clean = (text: string) => redact(text, [user.name, place.name, ...(user.externalId ? [user.externalId] : [])]);
    const missed = responses.filter((r) => !r.correct && r.phase === "practice").sort((a, b) => b.at.localeCompare(a.at))[0];
    const practising = record.phase === "practice";
    const context: TutorContext = {
      intent: body.intent, message: clean(body.message?.trim() ?? "").slice(0, LIMITS.messageChars), objective: skill.objective, keyIdea: skill.lesson.keyIdea,
      prompt: practising ? item.prompt : null,
      // Before practice starts there is no question to hint at, so the lesson's key idea is offered.
      hints: practising ? item.hints : [skill.lesson.keyIdea], alternateExample: exampleFor(item, skill),
      hintsServed: record.hintsServed[item.id] ?? 0,
      misconception: (missed?.misconception && release.misconceptionLabels[missed.misconception]) || null,
      recent: recentWithin(messages
        .filter((m) => !m.restricted && m.itemId === currentItemId(record))
        .sort((a, b) => a.at.localeCompare(b.at))
        .slice(-LIMITS.recentMessages)
        .map((m) => ({ role: m.role, text: clean(m.text).slice(0, LIMITS.recentChars) }))),
    };
    if (!held.by) {
      held.by = user.id;
      answering.set(user.id, (answering.get(user.id) ?? 0) + 1);
    }
    return { context, item, user, record, capped: turns >= LIMITS.modelPerSession };
  });
  if ("refusal" in prepared) throw new HttpError(409, prepared.refusal!);
  if ("done" in prepared) return prepared.done!;

  const { context, item, user, record: before, capped } = prepared;
  // The provider is called outside the transaction, so everything it depended on is checked again before saving.
  const outcome = capped ? authoredTurn(context, item, "session_cap") : await tutorTurn(context, item);

  if (outcome.kind === "safety") {
    // Committed first and on its own: a lesson that closed or a sign-in that ended meanwhile must not lose the case.
    await repo.transaction(async (db) => {
      await db.scope(user.schoolId);
      const [current, learner] = await Promise.all([db.sessions.get(before.id), db.users.get(user.id)]);
      if (current && learner) await escalate(db, learner, current, outcome.category, body, outcome.metrics.fallbackReason === "output_safety" ? "output" : "model", outcome.metrics);
    });
  }
  return await repo.transaction(async (db) => {
    const student = await authenticate(db, token, ["student"]);
    await db.scope(student.schoolId);
    const record = await ownSession(db, student, sessionId);
    if (outcome.kind === "safety") {
      if (!tutorOpen(record)) return { refusal: SAFETY_REPLY };
      return toSession(db, record, { requestId: body.requestId, own: true });
    }
    if ((await db.messages.list({ sessionId, requestId: body.requestId })).length) return toSession(db, record);
    if (!tutorOpen(record)) throw new HttpError(409, CLOSED);
    if (helpItem(record).id !== item.id) throw new HttpError(409, MOVED_ON);
    const asked = body.message?.trim() || (body.intent === "example" ? EXAMPLE_BUTTON : HINT_BUTTON);
    await addTurn(db, record, body.requestId, currentItemId(record), asked, outcome, false);
    const served = record.hintsServed[item.id] ?? 0;
    const next = await db.sessions.put({
      ...record, hintsServed: outcome.advances ? { ...record.hintsServed, [item.id]: served + 1 } : record.hintsServed, updatedAt: nowIso(),
    });
    await Promise.all([
      addEvent(db, student.id, record.classId, "hint_served", "Asked the tutor for help", skillTitle(record.skillId) ?? ""),
      touchPresence(db, student.id, record.classId, true),
      bumpClass(db, record.classId),
      emit(db, {
        schoolId: student.schoolId, type: "tutor_turn", actorId: student.id, subjectId: student.id, sessionId: record.id,
        payload: { source: outcome.source, intent: body.intent, struggleSignal: outcome.flag === "struggle", ...measured(outcome.metrics) },
      }),
    ]);
    return toSession(db, next);
  }).then((result) => {
    if ("refusal" in result) throw new HttpError(409, result.refusal);
    return result;
  });
}
