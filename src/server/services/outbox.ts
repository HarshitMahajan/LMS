/** Transactional outbox: call `emit` in the same transaction as the change it describes. */
import type { Database } from "../store/repository";
import type { OutboxRecord } from "../store/types";
import { newId, nowIso } from "../util";

export interface EventInput {
  schoolId: string;
  type: string;
  actorId?: string | null;
  subjectId?: string | null;
  sessionId?: string | null;
  /** Ids and operational metadata only: never names, answers or message text. */
  payload?: OutboxRecord["payload"];
}

export async function emit(db: Database, input: EventInput): Promise<OutboxRecord> {
  const at = nowIso();
  return db.outbox.put({
    id: newId("obx"), schoolId: input.schoolId, type: input.type, actorId: input.actorId ?? null, subjectId: input.subjectId ?? null,
    sessionId: input.sessionId ?? null, payload: input.payload ?? {}, occurredAt: at, availableAt: at, publishedAt: null, attemptCount: 0,
  });
}
