/**
 * Publishes outbox events. A consumer runs in the same transaction that stamps `publishedAt`, and the stamp is checked
 * again inside it, so the stamp is the receipt: each event takes effect exactly once however many workers run.
 */
import { log, logError } from "../log";
import { planSafetyAlerts } from "../services/notify";
import type { Database, Repository } from "../store/repository";
import type { OutboxRecord } from "../store/types";
import { inSchool } from "./scope";

const BATCH = 200;
const MAX_RETRY_MS = 60 * 60_000;

type Consumer = (db: Database, event: OutboxRecord, now: Date) => Promise<void>;

/** Events without a consumer are only stamped: they are the durable record other systems can read later. */
const CONSUMERS: Record<string, Consumer> = {
  /** Alerts are normally queued with the case; this repeats the plan in case the writer did not. */
  safety_case_opened: async (db, event, now) => {
    const caseId = event.payload.caseId;
    const record = typeof caseId === "string" ? await db.safetyCases.get(caseId) : undefined;
    if (record && record.schoolId === event.schoolId) await planSafetyAlerts(db, record, now);
  },
};

export async function publishOutbox(repository: Repository, schoolId: string, now: Date, consumers = CONSUMERS): Promise<number> {
  const at = now.toISOString();
  const due = await inSchool(repository, schoolId, async (db) =>
    (await db.outbox.list({ schoolId, publishedAt: null }))
      .filter((e) => e.availableAt <= at)
      .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))
      .slice(0, BATCH));
  if (!due.length) return 0;

  const plain = due.filter((e) => !consumers[e.type]);
  let published = await inSchool(repository, schoolId, async (db) => {
    const fresh = (await Promise.all(plain.map((e) => db.outbox.get(e.id)))).filter((e) => e && !e.publishedAt) as OutboxRecord[];
    await Promise.all(fresh.map((e) => db.outbox.put({ ...e, publishedAt: at, attemptCount: e.attemptCount + 1 })));
    return fresh.length;
  });

  for (const event of due.filter((e) => consumers[e.type])) {
    try {
      published += await inSchool(repository, schoolId, async (db) => {
        const fresh = await db.outbox.get(event.id);
        if (!fresh || fresh.publishedAt) return 0;
        await consumers[event.type](db, fresh, now);
        await db.outbox.put({ ...fresh, publishedAt: at, attemptCount: fresh.attemptCount + 1 });
        return 1;
      });
    } catch (error) {
      // One bad event must not hold up the ones behind it.
      logError("outbox.consumer_failed", error, { eventId: event.id, schoolId, type: event.type, attempt: event.attemptCount + 1 });
      await inSchool(repository, schoolId, async (db) => {
        const fresh = await db.outbox.get(event.id);
        if (!fresh || fresh.publishedAt) return;
        const wait = Math.min(60_000 * 2 ** fresh.attemptCount, MAX_RETRY_MS);
        await db.outbox.put({ ...fresh, attemptCount: fresh.attemptCount + 1, availableAt: new Date(now.getTime() + wait).toISOString() });
      });
    }
  }
  if (published) log("info", "outbox.published", { schoolId, count: published });
  return published;
}
