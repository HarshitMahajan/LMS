/** Class report. The CSV files are rendered from the same object as the JSON, so the numbers cannot differ. */
import type { Report } from "@/domain/contracts";
import { POLICY } from "@/domain/enums";
import { QUALIFYING_MINUTES, QUALIFYING_SESSIONS, REPORT_PRESETS, percentOf, reportGaps, reportMetrics, type ReportPreset } from "@/domain/rules/reporting";
import { HttpError } from "../errors";
import type { Database } from "../store/repository";
import type { Authorization, ClassRoom, Enrollment, SessionRecord } from "../store/types";
import { activeMinutes, localDate, shiftDate, weekStart } from "../util";
import { school } from "./common";

/** Activity separated by less than this belongs to the same sitting. */
const SITTING_GAP_MS = 30 * 60_000;
const DAY_MS = 86_400_000;

interface Interval { startAt: string; endAt: string }

function sittings(intervals: Interval[]) {
  const out: Interval[][] = [];
  for (const interval of [...intervals].sort((a, b) => a.startAt.localeCompare(b.startAt))) {
    const current = out.at(-1);
    if (current && Date.parse(interval.startAt) - Date.parse(current.at(-1)!.endAt) < SITTING_GAP_MS) current.push(interval);
    else out.push([interval]);
  }
  return out;
}

function parseDate(value: string | null, zone: string, fallback: string): string {
  if (!value) return fallback;
  if (!/^\d{4}-\d{2}-\d{2}/.test(value) || Number.isNaN(Date.parse(value))) throw new HttpError(400, "Use dates in the form YYYY-MM-DD.");
  return value.length === 10 ? value : localDate(value, zone);
}

export interface RangeInput { from?: string | null; to?: string | null; preset?: string | null }

/** Presets are resolved here so that "this week" means the school's week, whatever clock the browser has. */
export function resolveRange(input: RangeInput, zone: string, now = new Date()): { from: string; to: string } {
  const today = localDate(now, zone);
  if (input.preset) {
    if (!Object.hasOwn(REPORT_PRESETS, input.preset)) throw new HttpError(400, "That date range is not available.");
    const monday = weekStart(today);
    const year = Number(today.slice(0, 4)) - (today.slice(5, 7) < "08" ? 1 : 0);
    const ranges: Record<ReportPreset, { from: string; to: string }> = {
      this_week: { from: monday, to: today },
      last_week: { from: shiftDate(monday, -7), to: shiftDate(monday, -1) },
      last_4_weeks: { from: shiftDate(monday, -28), to: shiftDate(monday, -1) },
      last_28_days: { from: shiftDate(today, -27), to: today },
      school_year: { from: `${year}-08-01`, to: today },
    };
    return ranges[input.preset as ReportPreset];
  }
  const to = parseDate(input.to ?? null, zone, today);
  const from = parseDate(input.from ?? null, zone, shiftDate(to, -6));
  if (from > to) throw new HttpError(400, "The start date must be on or before the end date.");
  return { from, to };
}

/** A delayed sample is late when it was handed in after day 14 of the validation before it. */
function isLate(sample: SessionRecord, sessions: SessionRecord[]): boolean {
  const at = sample.result!.submittedAt;
  const validated = sessions
    .filter((s) => s.studentId === sample.studentId && s.skillId === sample.skillId && s.result?.outcome === "validated" && s.result.submittedAt < at)
    .map((s) => s.result!.submittedAt).sort().at(-1);
  return validated !== undefined && Date.parse(at) - Date.parse(validated) > POLICY.retentionMaxDays * DAY_MS;
}

/** False once a recorded guardian consent has been withdrawn or has run out, with no other still in force on that day. */
function authorized(records: Authorization[], studentId: string, day: string, zone: string): boolean {
  const mine = records.filter((a) => a.kind === "guardian_consent" && a.subjectUserId === studentId);
  return !mine.length || mine.some((a) => !a.revokedAt && (!a.expiresAt || localDate(a.expiresAt, zone) >= day));
}

export async function buildReport(db: Database, room: ClassRoom, range: RangeInput, now = new Date()): Promise<Report> {
  const [home, enrollments, activity, events, responses, sessions, authorizations, waiting] = await Promise.all([
    school(db, room.schoolId), db.enrollments.list({ classId: room.id }), db.activity.list({ classId: room.id }), db.events.list({ classId: room.id }),
    db.responses.list({ classId: room.id }), db.sessions.list({ classId: room.id, closed: true }), db.authorizations.list({ schoolId: room.schoolId }),
    // A follow-up result counts from the moment it is submitted, before the student closes the page.
    db.sessions.list({ classId: room.id, closed: false, phase: "result" }),
  ]);
  const zone = home.timeZone;
  const today = localDate(now, zone);
  const { from, to } = resolveRange(range, zone, now);
  const day = (at: string) => localDate(at, zone);
  const within = (at: string) => day(at) >= from && day(at) <= to;
  const finished = [...sessions, ...waiting].filter((s) => s.result);

  // One row per student, even after leaving and coming back: the current or latest enrollment decides.
  const enrolled = new Map<string, { latest: Enrollment; first: string }>();
  for (const e of enrollments) {
    if (day(e.startedAt) > to || (e.endedAt && day(e.endedAt) < from)) continue;
    const known = enrolled.get(e.studentId);
    const later = !known || (known.latest.endedAt !== null && (!e.endedAt || e.endedAt > known.latest.endedAt));
    enrolled.set(e.studentId, { latest: later ? e : known.latest, first: !known || e.startedAt < known.first ? e.startedAt : known.first });
  }
  const people = await Promise.all([...enrolled].map(([studentId, stay]) =>
    Promise.all([db.users.get(studentId), db.skillStates.list({ studentId }), db.placements.get(studentId)]).then(([user, states, snapshot]) => ({ user, states, snapshot, stay }))));

  const learners = people.flatMap(({ user, states, snapshot, stay }) => {
    if (!user) return [];
    const mine = <T extends { studentId: string }>(rows: T[]) => rows.filter((r) => r.studentId === user.id);
    const left = stay.latest.endedAt && day(stay.latest.endedAt) <= to ? day(stay.latest.endedAt) : null;
    const allowed = authorized(authorizations, user.id, to < today ? to : today, zone);
    const allActivity = mine(activity);
    const groups = sittings(allActivity.filter((i) => within(i.startAt)));
    const log = mine(events);
    const placedAt = [...log.filter((e) => e.type === "placement_completed").map((e) => e.at), ...(snapshot?.estimates.length ? [snapshot.at] : [])]
      .sort().filter((at) => day(at) <= to)[0] ?? null;
    const secondSession = sittings(allActivity)[1]?.[0].startAt;
    const samples = mine(finished).filter((s) => s.kind === "retention" && within(s.result!.submittedAt));
    const late = samples.filter((s) => isLate(s, finished));
    const onTime = samples.filter((s) => !late.includes(s));
    return [{
      user, stay, left, allowed, groups, placedAt, late, onTime, samples,
      eligible: !left && user.active && allowed,
      activated: placedAt !== null && (!secondSession || day(placedAt) <= day(secondSession)),
      qualifying: groups.filter((g) => activeMinutes(g) >= QUALIFYING_MINUTES).map((g) => day(g[0].startAt)),
      activeDays: new Set(groups.flat().map((i) => day(i.startAt))),
      firstTime: log.filter((e) => e.type === "mastery_validated" && within(e.at)).map((e) => day(e.at)),
      attempts: mine(responses).filter((r) => within(r.at)).length,
      outstanding: states.filter((s) => s.status === "validated" && s.retentionDueAt && day(s.retentionDueAt) <= to).length,
    }];
  }).sort((a, b) => a.user.name.localeCompare(b.user.name));

  /* Weeks run Monday to Sunday in the school's time zone, from the first enrollment to today. */
  const firstDay = learners.map((l) => day(l.stay.first)).sort()[0];
  const start = firstDay && firstDay > from ? firstDay : from;
  const end = to < today ? to : today;
  const weeks: Report["weeks"] = [];
  const weekly: number[][] = [];
  for (let monday = weekStart(start); firstDay && monday <= end; monday = shiftDate(monday, 7)) {
    const sunday = shiftDate(monday, 6);
    const lastDay = sunday < end ? sunday : end;
    const inWeek = (date: string) => date >= monday && date <= sunday;
    const members = learners.filter((l) => l.user.active && l.allowed && day(l.stay.first) <= lastDay && (!l.stay.latest.endedAt || day(l.stay.latest.endedAt) > lastDay));
    const participated = members.filter((l) => l.qualifying.filter(inWeek).length >= QUALIFYING_SESSIONS);
    weeks.push({
      start: monday, end: sunday, complete: monday >= from && sunday <= to && sunday < today, eligible: members.length, participated: participated.length,
      progressed: members.filter((l) => l.firstTime.some(inWeek)).length, absent: members.filter((l) => ![...l.activeDays].some(inWeek)).length,
    });
    weekly.push(participated.map((l) => learners.indexOf(l)));
  }
  const headline = weeks.findLast((w) => w.complete) ?? weeks.at(-1);
  const eligible = learners.filter((l) => l.eligible);
  const share = (count: number, of = eligible.length) => ({ count, rate: of ? count / of : 0 });
  const sum = (pick: (l: (typeof learners)[number]) => number) => eligible.reduce((total, l) => total + pick(l), 0);
  const joined = (l: (typeof learners)[number]) => day(l.stay.first) > from;
  const completed = sum((l) => l.onTime.length);
  const late = sum((l) => l.late.length);

  return {
    classId: room.id, className: room.name, from, to, timeZone: zone, eligible: eligible.length,
    participation: {
      ...share(headline?.participated ?? 0, headline?.eligible ?? 0), eligible: headline?.eligible ?? 0,
      weekStart: headline?.start ?? null, weekEnd: headline?.end ?? null, complete: headline?.complete ?? false,
    },
    placement: { ...share(eligible.filter((l) => l.activated).length), finished: eligible.filter((l) => l.placedAt).length },
    validatedProgress: share(eligible.filter((l) => l.firstTime.length > 0).length),
    retention: { passed: sum((l) => l.onTime.filter((s) => s.result!.outcome === "retained").length), completed, late, due: completed + late + sum((l) => l.outstanding) },
    weeks,
    gaps: {
      noActivity: eligible.filter((l) => !l.groups.length).length, placementMissing: eligible.filter((l) => !l.placedAt).length, followUpsOpen: sum((l) => l.outstanding),
      joinedLate: eligible.filter(joined).length, leftClass: learners.filter((l) => l.left).length,
      deactivated: learners.filter((l) => !l.left && !l.user.active).length, notAuthorized: learners.filter((l) => !l.left && l.user.active && !l.allowed).length,
    },
    rows: learners.map((l, i) => ({
      studentId: l.user.id, name: l.user.name, sessions: l.groups.length, activeMinutes: activeMinutes(l.groups.flat()), attempts: l.attempts,
      newMastery: l.firstTime.length, retained: l.samples.filter((s) => s.result!.outcome === "retained").length,
      eligible: l.eligible, qualifyingWeeks: weekly.filter((w) => w.includes(i)).length, placementDone: l.placedAt !== null,
      rosterChange: l.left ? `Left the class on ${l.left}` : !l.user.active ? "Account deactivated" : !l.allowed ? "Authorization ended" : joined(l) ? `Joined on ${day(l.stay.first)}` : null,
      absence: l.groups.length ? null : "No activity in this range",
      missing: [
        l.placedAt ? null : "Placement not finished", l.outstanding ? `${l.outstanding} follow-up${l.outstanding === 1 ? "" : "s"} due and not completed` : null,
      ].filter(Boolean).join("; ") || null,
    })),
  };
}

/** Quotes every cell and defuses values a spreadsheet would run as a formula, including ones hidden behind spaces. */
export function csvCell(value: string | number | null): string {
  let text = value === null ? "" : String(value);
  if (/^[\t\r\n]|^\s*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

const csv = (rows: (string | number | null)[][]) => rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";

export function reportCsv(report: Report): string {
  return csv([
    ["class", "from", "to", "time_zone", "student_id", "name", "eligible", "sessions", "active_minutes", "attempts", "new_mastery", "retained", "weeks_participated", "placement_finished", "roster_change", "absence", "missing_data"],
    ...report.rows.map((r) => [
      report.className, report.from, report.to, report.timeZone, r.studentId, r.name, r.eligible ? "yes" : "no", r.sessions, r.activeMinutes, r.attempts,
      r.newMastery, r.retained, r.qualifyingWeeks, r.placementDone ? "yes" : "no", r.rosterChange, r.absence, r.missing,
    ]),
  ]);
}

/** Class totals with their denominators and definitions, then one line per school week. */
export function reportSummaryCsv(report: Report): string {
  const line = (section: string, name: string, count: number, of: number | null, percent: string | null, definition: string) =>
    [report.className, report.from, report.to, report.timeZone, section, name, count, of, percent, definition];
  return csv([
    ["class", "from", "to", "time_zone", "section", "measure", "count", "out_of", "percent", "definition"],
    ...reportMetrics(report).map((m) => line("measure", m.key, m.count, m.of, m.percent, m.definition)),
    ...report.weeks.flatMap((w) => [
      line(`week ${w.start} to ${w.end}`, "weekly_participation", w.participated, w.eligible, percentOf(w.participated, w.eligible), w.complete ? "Complete week" : "Partial week"),
      line(`week ${w.start} to ${w.end}`, "weekly_validated_progress", w.progressed, w.eligible, percentOf(w.progressed, w.eligible), w.complete ? "Complete week" : "Partial week"),
      line(`week ${w.start} to ${w.end}`, "no_activity", w.absent, w.eligible, percentOf(w.absent, w.eligible), w.complete ? "Complete week" : "Partial week"),
    ]),
    ...reportGaps(report).map((g) => line("missing data", g.key, g.count, null, null, g.label)),
  ]);
}
