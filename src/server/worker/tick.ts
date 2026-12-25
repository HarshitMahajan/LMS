/**
 * One pass of all background work. Safe to repeat and to run in several processes at once: every step re-reads what it
 * is about to change inside its own transaction. Idle and offline flags are not handled here because they are derived
 * from the last heartbeat whenever a class is read.
 */
import { refreshCurriculum } from "../curriculum/registry";
import { emailConfigured, inquiriesHaveOwnKey, sendEmail, type SendEmail } from "../email";
import { log, logError } from "../log";
import type { Repository } from "../store/repository";
import { BATCH, FIRST_SHARE, escalate, sendDue } from "./deliveries";
import { expireAccess, expireRosterFiles, handOffInquiries, queueRetention } from "./housekeeping";
import { publishOutbox } from "./outbox";
import { inSystem } from "./scope";
import { WORKER_STATE_ID } from "./state";

export interface TickResult {
  published: number; escalated: number; sent: number; failed: number; abandoned: number;
  inquiries: number; retention: number; expired: number;
  /** Steps that threw. The others still ran. */
  errors: number;
}

const SCHOOLS_AT_ONCE = 4;

export async function runTick(repository: Repository, now: Date, send: SendEmail = sendEmail): Promise<TickResult> {
  const started = Date.now();
  const total: TickResult = { published: 0, escalated: 0, sent: 0, failed: 0, abandoned: 0, inquiries: 0, retention: 0, expired: 0, errors: 0 };
  const step = async (name: string, schoolId: string | undefined, run: () => Promise<Partial<TickResult>>) => {
    try {
      for (const [key, value] of Object.entries(await run())) total[key as keyof TickResult] += value;
    } catch (error) {
      total.errors++;
      logError("worker.step_failed", error, { step: name, schoolId });
    }
  };

  const schools = await inSystem(repository, (db) => db.schools.list());
  const eachSchool = async (run: (schoolId: string) => Promise<void>) => {
    for (let i = 0; i < schools.length; i += SCHOOLS_AT_ONCE) await Promise.all(schools.slice(i, i + SCHOOLS_AT_ONCE).map((s) => run(s.id)));
  };

  // Every school's safety alerts go out before any slower work starts.
  await eachSchool(async (id) => {
    await step("outbox", id, async () => ({ published: await publishOutbox(repository, id, now) }));
    await step("escalate", id, async () => ({ escalated: await escalate(repository, id, now) }));
  });
  // A few from every school first, then the rest, so a school with many cases cannot hold up the others.
  const unfinished = new Set(schools.map((s) => s.id));
  for (const limit of [FIRST_SHARE, BATCH - FIRST_SHARE]) {
    await eachSchool(async (id) => {
      if (unfinished.has(id)) await step("deliveries", id, async () => {
        const { more, ...sent } = await sendDue(repository, id, now, send, limit);
        if (!more) unfinished.delete(id);
        return sent;
      });
    });
  }
  // Inquiries share the email service's limits with alerts, so they wait while any alert is waiting or failing.
  if (inquiriesHaveOwnKey() || (!unfinished.size && !total.failed)) {
    await step("inquiries", undefined, async () => ({ inquiries: await handOffInquiries(repository, now, send) }));
  }
  await eachSchool(async (id) => {
    await step("retention", id, async () => {
      await refreshCurriculum(repository); // samples are drawn from the current release
      return { retention: await queueRetention(repository, id, now) };
    });
    await step("roster_files", id, async () => ({ expired: await expireRosterFiles(repository, id, now) }));
  });
  await step("access", undefined, async () => ({ expired: await expireAccess(repository, now) }));

  await inSystem(repository, (db) => db.workerState.put({ id: WORKER_STATE_ID, lastTickAt: now.toISOString() }));
  log(total.errors ? "warn" : "info", "worker.tick", { ...total, durationMs: Date.now() - started, emailConfigured: emailConfigured() });
  return total;
}
