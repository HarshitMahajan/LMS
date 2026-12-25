/** Slower background chores: due follow-ups, inquiry hand-off and expiry of short-lived data. */
import { EmailError, inquiryEmailConfigured, type SendEmail } from "../email";
import { log, logError } from "../log";
import { retentionSession } from "../services/learning";
import type { Repository } from "../store/repository";
import type { Inquiry } from "../store/types";
import { hash } from "../util";
import { inSchool, inSystem } from "./scope";
import { backoffMs } from "./deliveries";
import { INQUIRY_LEASE_ID } from "./state";

/** Uploaded roster files are only needed between the preview and the commit. */
export const ROSTER_FILE_HOURS = 24;
const RETENTION_BATCH = 50;
const EXPIRY_BATCH = 500;

/** Opens the delayed follow-up for each learner whose window has started, with the same rules the learner's own page uses. */
export async function queueRetention(repository: Repository, schoolId: string, now: Date): Promise<number> {
  const students = await inSchool(repository, schoolId, async (db) => {
    const at = now.toISOString();
    const users = await db.users.list({ schoolId, role: "student", active: true });
    const ids = new Set(users.map((u) => u.id));
    const [states, enrollments, open] = await Promise.all([
      db.skillStates.list({ status: "validated" }), db.enrollments.list({ endedAt: null }), db.sessions.list({ kind: "retention", closed: false }),
    ]);
    const enrolled = new Set(enrollments.map((e) => e.studentId));
    // One follow-up at a time; the next due skill is opened after this one is finished.
    const busy = new Set(open.map((s) => s.studentId));
    const due = new Set(states.filter((s) => s.retentionDueAt && s.retentionDueAt <= at && ids.has(s.studentId)).map((s) => s.studentId));
    return users.filter((u) => due.has(u.id) && enrolled.has(u.id) && !busy.has(u.id)).slice(0, RETENTION_BATCH);
  });
  const results = await Promise.allSettled(students.map((student) =>
    inSchool(repository, schoolId, async (db) => {
      const open = await db.sessions.list({ studentId: student.id, kind: "retention", closed: false });
      return open.length ? null : retentionSession(db, student);
    })));
  for (const r of results) if (r.status === "rejected") logError("retention.failed", r.reason, { schoolId });
  return results.filter((r) => r.status === "fulfilled" && r.value).length;
}

/** Inquiries are written by adults for this purpose, so the hand-off holds the contact details they gave. */
function inquiryText(inquiry: Inquiry): string {
  const line = (label: string, key: string) => (inquiry.body[key] === undefined || inquiry.body[key] === "" ? [] : [`${label}: ${String(inquiry.body[key])}`]);
  return [
    `Reference: ${inquiry.id}`, `Received: ${inquiry.at}`, "",
    ...line("Name", "name"), ...line("Work email", "workEmail"), ...line("Role", "role"), ...line("School", "school"), ...line("State", "state"),
    ...line("Grades", "grades"), ...line("Students", "students"), ...line("Needs", "needs"),
  ].join("\n");
}

const BUSY_MS = 5 * 60_000;
/** Over four hours of trying. After that the inquiry stays stored, marked, and is not tried again. */
export const INQUIRY_ATTEMPTS = 14;

/** Kept inside `body`, next to the form's fields. The form's schema drops unknown fields, so nobody can send this. */
interface HandOff { attempts: number; nextAt: string | null; gaveUp: boolean }
const handOffOf = (inquiry: Inquiry): HandOff => (inquiry.body.handOff as HandOff | undefined) ?? { attempts: 0, nextAt: null, gaveUp: false };

const recordFailure = (repository: Repository, id: string, now: Date, final: boolean) => inSystem(repository, async (db) => {
  const current = await db.inquiries.get(id);
  if (!current || current.handedOffAt) return false;
  const attempts = handOffOf(current).attempts + 1;
  const gaveUp = final || attempts >= INQUIRY_ATTEMPTS;
  const handOff: HandOff = { attempts, gaveUp, nextAt: gaveUp ? null : new Date(now.getTime() + backoffMs(attempts)).toISOString() };
  await db.inquiries.put({ ...current, body: { ...current.body, handOff } });
  return gaveUp;
});

/** Inquiries to send, for one worker at a time. If this process dies, the next one may go on after five minutes. */
const claimInquiries = (repository: Repository, now: Date) => inSystem(repository, async (db) => {
  const [waiting, lease] = await Promise.all([db.inquiries.list({ handedOffAt: null }), db.workerState.get(INQUIRY_LEASE_ID)]);
  const due = waiting.map((inquiry) => ({ inquiry, ...handOffOf(inquiry) })).filter((x) => !x.gaveUp && (!x.nextAt || x.nextAt <= now.toISOString()));
  if (!due.length || (lease && Date.parse(lease.lastTickAt) > now.getTime())) return [];
  await db.workerState.put({ id: INQUIRY_LEASE_ID, lastTickAt: new Date(now.getTime() + BUSY_MS).toISOString() });
  // One that failed before goes behind the ones not tried yet.
  return due.sort((a, b) => a.attempts - b.attempts || a.inquiry.at.localeCompare(b.inquiry.at)).slice(0, 10).map((x) => x.inquiry);
});

export async function handOffInquiries(repository: Repository, now: Date, send: SendEmail): Promise<number> {
  if (!inquiryEmailConfigured()) return 0;
  const waiting = await claimInquiries(repository, now);
  if (!waiting.length) return 0;
  const to = process.env.INQUIRY_EMAIL!.trim();
  let done = 0;
  let failed = false;
  for (const inquiry of waiting) {
    const text = inquiryText(inquiry);
    try {
      await send({ use: "inquiry", to, subject: `Pilot inquiry ${inquiry.id}`, text, idempotencyKey: `inquiry-${inquiry.id}-${hash([process.env.EMAIL_FROM, to, text].join("\n")).toString(36)}` });
    } catch (error) {
      log("error", "inquiry.failed", { inquiryId: inquiry.id, code: error instanceof EmailError ? error.code : "unexpected" });
      const kind = error instanceof EmailError ? error.kind : "temporary";
      // The inquiry stays stored and unstamped. Refused settings are not its fault, so they do not count as a try.
      if (kind !== "configuration" && (await recordFailure(repository, inquiry.id, now, kind === "rejected"))) log("error", "inquiry.abandoned", { inquiryId: inquiry.id });
      if (kind === "rejected") continue;
      failed = true;
      break;
    }
    done += await inSystem(repository, async (db) => {
      const current = await db.inquiries.get(inquiry.id);
      if (!current || current.handedOffAt) return 0;
      await db.inquiries.put({ ...current, handedOffAt: now.toISOString() });
      return 1;
    });
  }
  // After a failure the claim is left to run out, which is also the pause before the next try.
  if (!failed) await inSystem(repository, (db) => db.workerState.delete(INQUIRY_LEASE_ID));
  return done;
}

/** Sign-ins and account links past their end date. */
export function expireAccess(repository: Repository, now: Date): Promise<number> {
  const at = now.toISOString();
  return inSystem(repository, async (db) => {
    const [sessions, tokens] = await Promise.all([db.authSessions.list(), db.accountTokens.list()]);
    const oldSessions = sessions.filter((s) => s.expiresAt <= at).slice(0, EXPIRY_BATCH);
    const oldTokens = tokens.filter((t) => t.expiresAt <= at).slice(0, EXPIRY_BATCH);
    await Promise.all([...oldSessions.map((s) => db.authSessions.delete(s.id)), ...oldTokens.map((t) => db.accountTokens.delete(t.id))]);
    return oldSessions.length + oldTokens.length;
  });
}

/** The file and its preview hold learner names. A committed import keeps its totals so a repeated commit still gets its receipt; an abandoned preview is removed. */
export function expireRosterFiles(repository: Repository, schoolId: string, now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - ROSTER_FILE_HOURS * 3_600_000).toISOString();
  return inSchool(repository, schoolId, async (db) => {
    const old = (await db.imports.list({ schoolId })).filter((i) => i.createdAt <= cutoff && (i.csv !== "" || !i.committed));
    await Promise.all(old.map(async (i) => { await (i.committed ? db.imports.put({ ...i, csv: "", preview: { ...i.preview, rows: [] } }) : db.imports.delete(i.id)); }));
    return old.length;
  });
}
