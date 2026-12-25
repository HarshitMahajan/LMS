import { randomUUID } from "node:crypto";

export const newId = (prefix: string) => `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
export const nowIso = () => new Date().toISOString();

/** Small stable hash for deterministic choices such as which form a student starts on. */
export function hash(text: string): number {
  let value = 0;
  for (const char of text) value = (value * 31 + char.charCodeAt(0)) >>> 0;
  return value;
}

const formatters = new Map<string, Intl.DateTimeFormat>();
/** Calendar date (YYYY-MM-DD) of an instant in the school's time zone. */
export function localDate(at: Date | string, timeZone: string): string {
  let format = formatters.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
    formatters.set(timeZone, format);
  }
  return format.format(new Date(at));
}

export function shiftDate(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

/** Monday of the school week containing `date`. */
export function weekStart(date: string): string {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return shiftDate(date, -((day + 6) % 7));
}

export function activeMinutes(intervals: { startAt: string; endAt: string }[]): number {
  const ms = intervals.reduce((sum, i) => sum + Math.max(60_000, Date.parse(i.endAt) - Date.parse(i.startAt)), 0);
  return Math.round(ms / 60_000);
}
