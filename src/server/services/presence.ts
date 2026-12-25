import { AWAY_SECONDS, presenceOf } from "@/domain/rules/signals";
import type { Presence } from "@/domain/enums";
import type { Database } from "../store/repository";
import type { PresenceRecord } from "../store/types";
import { newId, nowIso } from "../util";

/** Gaps up to this long count as continuous work when estimating active minutes. */
const ACTIVE_GAP_MS = 120_000;

/** Records that the student's browser is there; `activity` marks meaningful work, not just an open tab. */
export async function touchPresence(db: Database, studentId: string, classId: string, activity: boolean, ping = false) {
  const now = nowIso();
  const [current, intervals] = await Promise.all([db.presence.get(studentId), activity ? db.activity.list({ studentId, classId }) : []]);
  const returning = !current || current.simulated !== null || Date.now() - Date.parse(current.lastSeenAt) > AWAY_SECONDS * 1000;
  const latest = intervals.sort((a, b) => b.endAt.localeCompare(a.endAt))[0];
  const continuing = latest && Date.now() - Date.parse(latest.endAt) <= ACTIVE_GAP_MS;
  await Promise.all([
    db.presence.put({ id: studentId, lastSeenAt: now, lastActivityAt: activity || returning ? now : current.lastActivityAt, pings: ping || (!returning && current.pings), simulated: null }),
    activity && db.activity.put(continuing ? { ...latest, endAt: now } : { id: newId("act"), studentId, classId, startAt: now, endAt: now }),
  ]);
}

/** Seeded students hold a steady state so the demo classroom stays believable while time passes. */
function effective(record: PresenceRecord, now: number) {
  const seen = Date.parse(record.lastSeenAt);
  const active = Date.parse(record.lastActivityAt);
  if (record.simulated === "working") return { lastSeenAt: now - 5_000, lastActivityAt: now - 20_000 };
  if (record.simulated === "idle") return { lastSeenAt: now - 5_000, lastActivityAt: Math.min(active, now - 180_000) };
  if (record.simulated === "offline") return { lastSeenAt: now - 300_000, lastActivityAt: now - 330_000 };
  // Without liveness pings, silence only shows inactivity: a quiet student cannot be told apart from a lost connection.
  const unknown = !record.pings && now - seen < AWAY_SECONDS * 1000;
  return { lastSeenAt: unknown ? now : seen, lastActivityAt: active };
}

export interface Signal { presence: Presence; lastSeenAt: string | null; lastActivityAt: string | null; simulated: boolean }

export function presenceFrom(record: PresenceRecord | undefined, lessonOpen: boolean, now = Date.now()): Signal {
  if (!record) return { presence: "not_started", lastSeenAt: null, lastActivityAt: null, simulated: false };
  const times = effective(record, now);
  return {
    presence: presenceOf({ lessonOpen, ...times }, now),
    simulated: record.simulated !== null,
    lastSeenAt: new Date(times.lastSeenAt).toISOString(),
    lastActivityAt: new Date(times.lastActivityAt).toISOString(),
  };
}
