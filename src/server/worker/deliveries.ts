/**
 * Sends due safety alerts in three steps: claim (transaction), send (no transaction open), record (transaction).
 * A claim moves `nextAttemptAt` forward, so another worker skips the row. If this process dies between sending and
 * recording, the claim runs out and the retry reuses the same idempotency key, which the email service answers without
 * sending again.
 */
import { EmailError, emailConfigured, type SendEmail } from "../email";
import { log, logError } from "../log";
import { audit } from "../services/common";
import { ACKNOWLEDGED, activeContacts, alertIdempotencyKey, isRepeat, planSafetyAlerts, safetyEmail } from "../services/notify";
import { isSerious } from "../services/safety-excerpt";
import type { Database, Repository } from "../store/repository";
import type { Delivery, SafetyRecord } from "../store/types";
import { inSchool } from "./scope";

export const MAX_ATTEMPTS = 8;
/** Small enough that a whole batch finishes, even with every request timing out, before its claims run out. */
export const BATCH = 10;
/** What every school may send before any school sends the rest of its batch. */
export const FIRST_SHARE = 3;
/** The email service accepts only a few requests a second. */
const PARALLEL = 2;
export const LEASE_MS = 2 * 60_000;
const CONFIGURATION_RETRY_MS = 5 * 60_000;

/** 1, 2, 4, 8, 16, then 30 minutes. All attempts fit well inside the 24 hours an idempotency key is remembered. */
export const backoffMs = (attempt: number) => Math.min(60_000 * 2 ** (attempt - 1), 30 * 60_000);

const later = (now: Date, ms: number) => new Date(now.getTime() + ms).toISOString();

/** Alerts missing contacts and widens alerts nobody acknowledged. Works from the cases, so a lost event cannot hide one. */
export async function escalate(repository: Repository, schoolId: string, now: Date): Promise<number> {
  const escalated = await inSchool(repository, schoolId, async (db) => {
    const waiting = await db.safetyCases.list({ schoolId, acknowledgedAt: null });
    if (!waiting.length) return [];
    const [contacts, deliveries] = await Promise.all([db.safetyContacts.list({ schoolId }), db.deliveries.list({ schoolId })]);
    const known = { contacts, deliveries };
    const results = await Promise.all(waiting.map(async (record) => ({ record, result: await planSafetyAlerts(db, record, now, known) })));
    return results.filter((r) => r.result === "escalated").map((r) => r.record.id);
  });
  for (const caseId of escalated) log("warn", "safety.escalated", { schoolId, caseId });
  return escalated.length;
}

interface Claim { delivery: Delivery; to: string }

/**
 * The order in which due alerts are sent. Students take turns, so nobody's messages can hold up the alert about someone else.
 * Within a turn, new cases of self-harm, abuse or violence go first, then retries of those, then everything else, oldest first.
 */
export function takeTurns(due: Delivery[], cases: Map<string, SafetyRecord>): Delivery[] {
  const urgency = (d: Delivery) => {
    const record = cases.get(d.safetyCaseId!)!;
    if (!isSerious(record.category) || (record.deliveredAt && !isRepeat(d))) return 2;
    return d.attemptCount ? 1 : 0;
  };
  const byUrgency = (a: Delivery, b: Delivery) => urgency(a) - urgency(b) || a.createdAt.localeCompare(b.createdAt);
  const turns = new Map<string, number>();
  return [...due].sort(byUrgency).map((delivery) => {
    const { studentId } = cases.get(delivery.safetyCaseId!)!;
    const turn = turns.get(studentId) ?? 0;
    turns.set(studentId, turn + 1);
    return { delivery, turn };
  }).sort((a, b) => a.turn - b.turn || byUrgency(a.delivery, b.delivery)).map((x) => x.delivery);
}

/** Closed at most this many at a time; they cost a write, not an email. */
const CLOSE_BATCH = 100;

async function claim(db: Database, schoolId: string, now: Date, limit: number): Promise<{ claims: Claim[]; abandoned: number; more: boolean }> {
  const at = now.toISOString();
  const [queued, failed] = await Promise.all((["queued", "failed"] as const).map((status) => db.deliveries.list({ schoolId, channel: "email", status })));
  const ready = [...queued, ...failed].filter((d) => !d.nextAttemptAt || d.nextAttemptAt <= at);
  if (!ready.length) return { claims: [], abandoned: 0, more: false };
  const [cases, contacts] = await Promise.all([db.safetyCases.list({ schoolId, acknowledgedAt: null }), db.safetyContacts.list({ schoolId })]);
  const waiting = new Map(cases.map((c) => [c.id, c]));
  const reachable = new Map(activeContacts(contacts).map((c) => [c.id, c]));
  const isOpen = (d: Delivery) => d.safetyCaseId !== null && waiting.has(d.safetyCaseId);
  const order = takeTurns(ready.filter(isOpen), waiting);
  const due = [...order.slice(0, limit), ...ready.filter((d) => !isOpen(d)).slice(0, CLOSE_BATCH)];

  const claims: Claim[] = [];
  let abandoned = 0;
  await Promise.all(due.map(async (delivery) => {
    const contact = delivery.contactId ? reachable.get(delivery.contactId) : undefined;
    const stop = !isOpen(delivery) ? ACKNOWLEDGED
      : !contact ? "This contact is no longer active."
      : delivery.attemptCount >= MAX_ATTEMPTS ? delivery.lastError ?? "Every attempt ended without an answer from the email service."
      : null;
    if (stop) {
      if (stop !== ACKNOWLEDGED) abandoned++;
      await db.deliveries.put({ ...delivery, status: "abandoned", nextAttemptAt: null, lastError: stop });
      return;
    }
    const claimed = { ...delivery, attemptCount: delivery.attemptCount + 1, nextAttemptAt: later(now, LEASE_MS) };
    await db.deliveries.put(claimed);
    claims.push({ delivery: claimed, to: contact!.email });
  }));
  // Sent in the order of the turns, whichever write finished first.
  claims.sort((a, b) => order.findIndex((d) => d.id === a.delivery.id) - order.findIndex((d) => d.id === b.delivery.id));
  return { claims, abandoned, more: order.length > limit };
}

type Outcome = "sent" | "failed" | "abandoned";

async function deliver(repository: Repository, { delivery, to }: Claim, now: Date, send: SendEmail): Promise<Outcome> {
  const { id: deliveryId, schoolId } = delivery;
  const caseId = delivery.safetyCaseId!;
  const { subject, text } = safetyEmail(isRepeat(delivery));
  let error: EmailError | null = null;
  try {
    await send({ to, subject, text, idempotencyKey: alertIdempotencyKey(deliveryId, to, text) });
  } catch (e) {
    error = e instanceof EmailError ? e : new EmailError("temporary", "unexpected");
    if (!(e instanceof EmailError)) logError("delivery.unexpected", e, { deliveryId, schoolId });
  }

  const outcome = await inSchool<Outcome>(repository, schoolId, async (db) => {
    const current = await db.deliveries.get(deliveryId);
    // Deleted with its learner's records, or already recorded by another worker.
    if (!current || current.status === "sent") return "sent";
    if (!error) {
      const sentAt = now.toISOString();
      await db.deliveries.put({ ...current, status: "sent", sentAt, nextAttemptAt: null, lastError: null });
      const record = await db.safetyCases.get(caseId);
      if (record && !record.deliveredAt) await db.safetyCases.put({ ...record, deliveredAt: sentAt });
      await audit(db, null, schoolId, "safety.alert_sent", `Safety case ${caseId}`);
      return "sent";
    }
    // Someone else claimed or closed it meanwhile; their result counts.
    if (current.attemptCount !== delivery.attemptCount || current.status === "abandoned") return "failed";
    const waitsForSettings = error.kind === "configuration";
    const stop = error.kind === "rejected" || (!waitsForSettings && current.attemptCount >= MAX_ATTEMPTS);
    await db.deliveries.put({
      ...current,
      status: stop ? "abandoned" : "failed",
      // Broken settings are not this contact's fault, so they do not use up attempts.
      attemptCount: waitsForSettings ? current.attemptCount - 1 : current.attemptCount,
      nextAttemptAt: stop ? null : later(now, waitsForSettings ? CONFIGURATION_RETRY_MS : backoffMs(current.attemptCount)),
      lastError: error.message,
    });
    return stop ? "abandoned" : "failed";
  });
  log(outcome === "sent" ? "info" : "error", `delivery.${outcome}`, { deliveryId, caseId, schoolId, attempt: delivery.attemptCount, code: error?.code });
  return outcome;
}

/** `more` says that alerts are still due after this. */
export async function sendDue(repository: Repository, schoolId: string, now: Date, send: SendEmail, limit = BATCH) {
  const totals = { sent: 0, failed: 0, abandoned: 0, more: false };
  // Alerts wait in the queue, unattempted, until email is set up. The safety screen says so.
  if (!emailConfigured()) return totals;
  const { claims, abandoned, more } = await inSchool(repository, schoolId, (db) => claim(db, schoolId, now, limit));
  totals.more = more;
  totals.abandoned += abandoned;
  for (let i = 0; i < claims.length; i += PARALLEL) {
    const outcomes = await Promise.allSettled(claims.slice(i, i + PARALLEL).map((c) => deliver(repository, c, now, send)));
    for (const outcome of outcomes) {
      if (outcome.status === "fulfilled") totals[outcome.value]++;
      else {
        // Not recorded: the claim expires and the same idempotency key is used again.
        totals.failed++;
        logError("delivery.record_failed", outcome.reason, { schoolId });
      }
    }
  }
  return totals;
}
