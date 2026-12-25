/**
 * Safety alert planning. Nothing is sent here: rows are written to `deliveries` and the worker sends them.
 * Contacts are tried in priority order, one at a time, until a person acknowledges the case.
 */
import { emailConfigured } from "../email";
import type { Database } from "../store/repository";
import type { Delivery, SafetyContact, SafetyRecord } from "../store/types";
import { hash, newId } from "../util";
import { audit } from "./common";

export const SAFETY_TEMPLATE = "safety_case_review";
const DEFAULT_ESCALATION_MINUTES = 15;

/** How long an unacknowledged alert waits before the next contact is alerted. */
export function escalationMinutes(): number {
  const value = Number(process.env.SAFETY_ESCALATION_MINUTES);
  return Number.isFinite(value) && value >= 1 ? value : DEFAULT_ESCALATION_MINUTES;
}

const emailKey = (caseId: string, contactId: string) => `safety:${caseId}:email:${contactId}`;
/** Told again about a case that became more serious. */
const repeatKey = (caseId: string, contactId: string, n: number) => `${emailKey(caseId, contactId)}:more:${n}`;
export const isRepeat = (delivery: Pick<Delivery, "dedupeKey">) => /:more:\d+$/.test(delivery.dedupeKey);
/** The first repeat goes out at once, later ones at least this far apart. They are delayed, never dropped. */
const REPEAT_GAP_MS = 10 * 60_000;
const inAppKey = (caseId: string) => `safety:${caseId}:in_app`;

export const activeContacts = (contacts: SafetyContact[]) =>
  contacts.filter((c) => c.active).sort((a, b) => a.priority - b.priority || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));

function row(record: SafetyRecord, input: Pick<Delivery, "channel" | "contactId" | "status" | "dedupeKey" | "nextAttemptAt" | "sentAt">, at: string): Delivery {
  return {
    id: newId("dlv"), schoolId: record.schoolId, safetyCaseId: record.id, template: SAFETY_TEMPLATE, attemptCount: 0, lastError: null, createdAt: at, ...input,
  };
}

/**
 * Adds whichever alerts the case is missing at `now`. Safe to repeat: existing alerts are never duplicated.
 * `known` lets a caller that already loaded the school's rows avoid one query per case.
 */
export async function planSafetyAlerts(
  db: Database, record: SafetyRecord, now: Date, known?: { contacts: SafetyContact[]; deliveries: Delivery[] },
): Promise<"none" | "alerted" | "escalated"> {
  if (record.acknowledgedAt) return "none";
  const [contacts, deliveries] = known
    ? [known.contacts, known.deliveries]
    : await Promise.all([db.safetyContacts.list({ schoolId: record.schoolId }), db.deliveries.list({ safetyCaseId: record.id })]);
  const at = now.toISOString();
  const mine = deliveries.filter((d) => d.safetyCaseId === record.id);

  if (!mine.some((d) => d.channel === "in_app")) {
    await db.deliveries.put(row(record, { channel: "in_app", contactId: null, status: "sent", dedupeKey: inAppKey(record.id), nextAttemptAt: null, sentAt: at }, at));
  }

  // Repeats say nothing about who has been reached, so they never put off the next contact.
  const emails = mine.filter((d) => d.channel === "email" && !isRepeat(d));
  const next = activeContacts(contacts).find((c) => !emails.some((d) => d.contactId === c.id));
  if (!next) return "none";
  // While someone's alert is still live, wait the agreed time before widening it. An abandoned alert reached nobody, so move on now.
  const live = emails.filter((d) => d.status !== "abandoned");
  if (live.length) {
    if (!emailConfigured()) return "none";
    const latest = Math.max(...live.map((d) => Date.parse(d.sentAt ?? d.createdAt)));
    if (now.getTime() - latest < escalationMinutes() * 60_000) return "none";
  }
  await db.deliveries.put(row(record, { channel: "email", contactId: next.id, status: "queued", dedupeKey: emailKey(record.id, next.id), nextAttemptAt: at, sentAt: null }, at));
  if (!emails.length) return "alerted";
  await audit(db, null, record.schoolId, "safety.alert_escalated", `Safety case ${record.id}`);
  return "escalated";
}

/** Call in the transaction that opens the case. */
export async function queueSafetyAlerts(db: Database, safetyCase: SafetyRecord): Promise<void> {
  await planSafetyAlerts(db, safetyCase, new Date());
}

/**
 * The case became more serious: everyone already told is told again. Someone whose first alert has not been tried yet needs no
 * second one. Call in the transaction that changed the case.
 */
export async function repeatSafetyAlerts(db: Database, record: SafetyRecord, now = new Date()): Promise<void> {
  const [contacts, deliveries] = await Promise.all([db.safetyContacts.list({ schoolId: record.schoolId }), db.deliveries.list({ safetyCaseId: record.id })]);
  await Promise.all(activeContacts(contacts).map(async ({ id: contactId }) => {
    const own = deliveries.filter((d) => d.channel === "email" && d.contactId === contactId);
    const untried = (d: Delivery) => (d.status === "queued" || d.status === "failed") && d.attemptCount === 0;
    if (!own.some((d) => d.status !== "abandoned") || own.some(untried)) return;
    const repeats = own.filter(isRepeat);
    const last = Math.max(0, ...repeats.map((d) => Date.parse(d.sentAt ?? d.createdAt)));
    const at = new Date(Math.max(now.getTime(), last + REPEAT_GAP_MS)).toISOString();
    await db.deliveries.put(row(record, {
      channel: "email", contactId, status: "queued", dedupeKey: repeatKey(record.id, contactId, repeats.length + 1), nextAttemptAt: at, sentAt: null,
    }, now.toISOString()));
  }));
}

/** An acknowledged case needs no more alerts. */
export async function cancelSafetyAlerts(db: Database, caseId: string): Promise<void> {
  const pending = (await db.deliveries.list({ safetyCaseId: caseId })).filter((d) => d.status === "queued" || d.status === "failed");
  await Promise.all(pending.map((d) => db.deliveries.put({ ...d, status: "abandoned", nextAttemptAt: null, lastError: ACKNOWLEDGED })));
}
export const ACKNOWLEDGED = "Not needed: the case was acknowledged first.";

/** The same alert always produces the same text, which is what makes its idempotency key safe to reuse. */
export function safetyEmail(repeat = false): { subject: string; text: string } {
  return {
    subject: repeat ? "An open safety case became more serious" : "A safety case needs review",
    text: [
      repeat ? "Something more serious was added to a safety case at your school that nobody has acknowledged yet." : "A safety case at your school is waiting for review.",
      "",
      `Sign in to review and acknowledge it: ${queueUrl() ?? "open Keystone and go to the safety queue."}`,
      "",
      "Details are only shown after you sign in. If you cannot sign in, follow your school's backup contact procedure.",
      "This inbox does not acknowledge the case. If nobody acknowledges it, the next contact on the school's list is alerted.",
    ].join("\n"),
  };
}

export function queueUrl(): string | null {
  try {
    return process.env.APP_URL ? new URL("/safety", process.env.APP_URL).toString() : null;
  } catch {
    return null;
  }
}

/** Resend refuses a key reused with different content, so a corrected sender, address or link gets its own key. */
export const alertIdempotencyKey = (deliveryId: string, to: string, text: string) => `${deliveryId}-${hash([process.env.EMAIL_FROM, to, text].join("\n")).toString(36)}`;
