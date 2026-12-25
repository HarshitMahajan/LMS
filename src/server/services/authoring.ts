/**
 * Curriculum authoring: draft, review, publish, retire. A draft belongs to the school that writes it; a published release
 * is served to every school, which is why publishing and retiring need a permission of their own (see `publishing`).
 */
import type { z } from "zod";
import {
  FILE_FORMAT, MAX_IMPORT_BYTES, draftFileSchema,
  type DraftFile, type DraftOverview, type DraftSkillView, type ImportProblem, type ImportResult, type ItemDraft, type Publishing, type ReleaseComparison, type ReleaseSummary,
  type SkillContent, type StudentPreview, type retireBody, type reviewBody, type startDraftBody,
} from "@/domain/authoring";
import type { CurriculumRelease } from "@/domain/curriculum";
import { validateRelease } from "@/domain/rules/publish";
import { demoEnabled, isNamedPublisher } from "../auth";
import {
  checkSkill, compose, contentOf, diffDraftSkill, diffReleases, newItemId, nextVersionId, rootId, sameContent, sameItem, sameWording, validateDraft,
} from "../curriculum/compare";
import { ensureReleases, loadedRelease, type LoadedRelease } from "../curriculum/registry";
import { release as live } from "../curriculum/release";
import { HttpError } from "../errors";
import type { Database } from "../store/repository";
import { DEMO_SCHOOL_ID } from "../store/seed";
import type { CurriculumDraft, DraftSkill, ReleaseRecord, UserRecord } from "../store/types";
import { newId, nowIso } from "../util";
import { audit } from "./common";
import { PRACTICE_REQUIRED } from "./learning";

type StartBody = z.infer<typeof startDraftBody>;

/* ---------- who may do what ---------- */

/**
 * A publish reaches students of every school, so the curriculum role alone is not enough: the operator names the people in
 * CURRICULUM_PUBLISHERS by account id. Ids, not emails, because a school admin chooses the email of an account they create.
 * Demo deployments hold no real learners, so there the demo school's curriculum staff may publish too.
 */
export function publishing(actor: UserRecord): Publishing {
  const allowed = actor.role === "curriculum" && (isNamedPublisher(actor.id) || (demoEnabled() && actor.schoolId === DEMO_SCHOOL_ID));
  return {
    allowed, accountId: actor.id,
    message: allowed
      ? "Publishing or retiring changes the curriculum for every school on this deployment."
      : "This curriculum is shared by every school, so only people named by the Keystone operator can publish or retire questions. You can still prepare, review and export a draft.",
  };
}
function requirePublisher(actor: UserRecord) {
  const { allowed, message, accountId } = publishing(actor);
  if (!allowed) throw new HttpError(403, `${message} To be added, give the operator your account id: ${accountId}.`);
}

const colleagues = (db: Database, actor: UserRecord) => db.users.list({ schoolId: actor.schoolId, role: "curriculum", active: true });

/** Names of people in the reader's school. Nobody learns the names of staff elsewhere. */
async function names(db: Database, actor: UserRecord, ids: (string | null | undefined)[]) {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  const found = new Map((await Promise.all(wanted.map((id) => db.users.get(id)))).flatMap((u) => (u && u.schoolId === actor.schoolId ? [[u.id, u.name] as const] : [])));
  return (id: string) => found.get(id) ?? "Someone at another school";
}

/* ---------- loading ---------- */

interface Open {
  draft: CurriculumDraft; rows: DraftSkill[]; base: LoadedRelease; changed: Map<string, SkillContent>;
  /** What the release would be if the draft were published now. */
  composed: CurriculumRelease;
  retired: Set<string>; releases: ReleaseRecord[]; currentId: string;
}

/** Read inside the transaction, so a decision to publish never rests on this server's memory of what is current. */
const servedId = async (db: Database) => (await db.curriculumHead.get("current"))?.releaseId ?? live.id;

const openDraft = async (db: Database, actor: UserRecord): Promise<CurriculumDraft | undefined> =>
  (await db.curriculumDrafts.list({ schoolId: actor.schoolId, status: "open" }))[0];

async function load(db: Database, actor: UserRecord, found?: CurriculumDraft): Promise<Open> {
  const draft = found ?? (await openDraft(db, actor));
  if (!draft) throw new HttpError(404, "There is no open draft. Start one first.");
  const [rows, releases, currentId] = await Promise.all([db.draftSkills.list({ draftId: draft.id }), db.releases.list(), servedId(db), ensureReleases(db, [draft.baseReleaseId])]);
  const base = loadedRelease(draft.baseReleaseId);
  if (!base) throw new Error(`Release ${draft.baseReleaseId} is not stored.`);
  const changed = new Map(rows.map((r) => [r.skillId, r.content]));
  // Read from the records, not from `base`: another server may have retired something a moment ago.
  const retired = new Set(releases.flatMap((r) => r.retirements.map((x) => x.itemId)));
  const active = { ...base.release, items: base.release.items.filter((i) => !retired.has(i.id)) };
  const composed = compose(active, changed, { id: draft.id, title: draft.title, publishedAt: nowIso() });
  return { draft, rows, base: { ...base, release: active }, changed, composed, retired, releases, currentId };
}

const STALE = "This changed since you opened it. Copy anything you still need, then reload to see the latest version.";
function expectRevision(actual: number, given: number) {
  if (actual !== given) throw new HttpError(409, STALE);
}

/** Every change to a skill also changes the draft row, so two changes at once meet there and one of them starts over. */
const touch = (db: Database, draft: CurriculumDraft, next: Partial<CurriculumDraft> = {}) =>
  db.curriculumDrafts.put({ ...draft, revision: draft.revision + 1, updatedAt: nowIso(), ...next });

/* ---------- review rules ---------- */

/** Why this person may not decide on this skill, or null when they may. */
function reviewBlock(row: DraftSkill, actor: UserRecord, people: UserRecord[]): string | null {
  if (row.status !== "submitted" || !row.authors.includes(actor.id)) return null;
  const able = people.filter((p) => !row.authors.includes(p.id));
  if (able.length) return `You worked on this skill, so someone else has to review it: ${able.map((p) => p.name).join(", ")}.`;
  return people.length < 2
    ? "You worked on this skill, and nobody else at your school has the curriculum role. Ask your school admin to add a second curriculum person to review it."
    : "Everyone with the curriculum role at your school has changed this skill since it was last approved. Ask your school admin to add another reviewer, or undo the changes to this skill.";
}

function blockersOf(open: Open, actor: UserRecord, checks: { check: string; passed: boolean }[]): string[] {
  const out: string[] = [];
  if (open.draft.baseReleaseId !== open.currentId) out.push("A newer release was published. Update this draft to it first.");
  if (!open.rows.length) out.push("Nothing has changed yet.");
  const waiting = (status: DraftSkill["status"], rest: string) => {
    const n = open.rows.filter((r) => r.status === status).length;
    if (n) out.push(`${n} ${n === 1 ? "skill" : "skills"} ${rest}`);
  };
  waiting("editing", "not yet submitted for review.");
  waiting("submitted", "waiting for review.");
  waiting("returned", "sent back for changes.");
  const failing = checks.filter((c) => !c.passed);
  if (failing.length) out.push(`${failing.length} of ${checks.length} release checks fail: ${failing.map((c) => c.check).join(", ")}.`);
  if (!publishing(actor).allowed) out.push("You do not have permission to publish.");
  return out;
}

/* ---------- reading ---------- */

export async function draftOverview(db: Database, actor: UserRecord): Promise<DraftOverview> {
  const [draft, people] = await Promise.all([openDraft(db, actor), colleagues(db, actor)]);
  const shared = { current: { id: live.id, title: live.title }, publishing: publishing(actor), otherReviewers: people.filter((p) => p.id !== actor.id).length };
  if (!draft) return { ...shared, draft: null };
  const open = await load(db, actor, draft);
  const nameOf = await names(db, actor, [draft.createdBy, ...open.rows.flatMap((r) => [r.updatedBy, r.reviewedBy])]);
  const who = (id: string | null | undefined) => (id ? nameOf(id) : null);
  const byId = new Map(open.rows.map((r) => [r.skillId, r]));
  const validation = validateDraft(open.composed, open.changed, open.retired);
  return {
    ...shared,
    draft: {
      id: draft.id, title: draft.title, note: draft.note, revision: draft.revision, baseReleaseId: draft.baseReleaseId, outdated: draft.baseReleaseId !== open.currentId,
      createdBy: who(draft.createdBy) ?? "Removed account", createdAt: draft.createdAt, updatedAt: draft.updatedAt,
      skills: open.composed.skills.map((skill) => {
        const row = byId.get(skill.id);
        return {
          id: skill.id, title: skill.title, standard: skill.standard, status: row?.status ?? "unchanged", updatedBy: who(row?.updatedBy), updatedAt: row?.updatedAt ?? null,
          comment: row?.status === "returned" ? row.comment : null, reviewedBy: who(row?.reviewedBy),
          canReview: row?.status === "submitted" && !row.authors.includes(actor.id),
        };
      }),
      validation, blockers: blockersOf(open, actor, validation),
    },
  };
}

const contentIn = (open: Open, skillId: string): SkillContent => {
  const content = open.changed.get(skillId) ?? contentOf(open.base.release, skillId);
  if (!content) throw new HttpError(404, "That skill is not in this draft.");
  return content;
};

export async function draftSkill(db: Database, actor: UserRecord, skillId: string): Promise<DraftSkillView> {
  const [open, people] = await Promise.all([load(db, actor), colleagues(db, actor)]);
  const content = contentIn(open, skillId);
  const row = open.rows.find((r) => r.skillId === skillId);
  const nameOf = await names(db, actor, [row?.submittedBy, row?.reviewedBy, ...(row?.authors ?? [])]);
  const blocked = row ? reviewBlock(row, actor, people) : null;
  const unapproved = row && row.status !== "approved" ? row.authors : [];
  const joining = unapproved.length > 0 && !unapproved.includes(actor.id);
  const reviewersLeft = people.some((p) => p.id !== actor.id && !unapproved.includes(p.id));
  return {
    id: skillId, draftId: open.draft.id, draftTitle: open.draft.title, revision: row?.revision ?? 0, status: row?.status ?? "unchanged", content,
    changes: row ? diffDraftSkill(open.base.release, open.composed, skillId, content) : null,
    checks: checkSkill(open.composed, skillId, content, open.retired),
    skills: open.composed.skills.map((s) => ({ id: s.id, title: s.title })), mistakes: open.composed.misconceptionLabels,
    review: {
      authors: (row?.authors ?? []).map(nameOf), submittedBy: row?.submittedBy ? nameOf(row.submittedBy) : null, submittedAt: row?.submittedAt ?? null,
      reviewedBy: row?.reviewedBy ? nameOf(row.reviewedBy) : null, reviewedAt: row?.reviewedAt ?? null, comment: row?.comment ?? null,
      canReview: row?.status === "submitted" && !blocked, blocked,
    },
    coauthorWarning: joining && !reviewersLeft ? `${unapproved.map(nameOf).join(" and ")} changed this skill. If you change it too, nobody at your school can approve it.` : null,
  };
}

/** The payload a student would get. Keys, hints, explanations and families are never part of it. */
export async function previewSkill(db: Database, actor: UserRecord, skillId: string): Promise<StudentPreview> {
  const { skill, items } = contentIn(await load(db, actor), skillId);
  return {
    title: skill.title, objective: skill.objective, lesson: skill.lesson,
    items: items.map((i) => ({
      id: i.id, pool: i.pool, form: i.form ?? null, prompt: i.prompt, responseType: i.responseType,
      ...(i.choices ? { choices: i.choices.map(({ id, label }) => ({ id, label })) } : {}),
    })),
  };
}

/* ---------- draft ---------- */

export async function startDraft(db: Database, actor: UserRecord, body: StartBody): Promise<DraftOverview> {
  if (await openDraft(db, actor)) throw new HttpError(409, "Your school already has an open draft. Continue that one, or discard it first.");
  const now = nowIso();
  const draft = await db.curriculumDrafts.put({
    id: newId("drf"), schoolId: actor.schoolId, title: body.title, note: body.note, baseReleaseId: await servedId(db), status: "open", revision: 1,
    createdBy: actor.id, createdAt: now, updatedAt: now, publishedReleaseId: null,
  });
  await audit(db, actor, actor.schoolId, "curriculum.draft_started", `Draft ${draft.id} from release ${draft.baseReleaseId}`);
  return draftOverview(db, actor);
}

async function requireOpen(db: Database, actor: UserRecord, revision: number): Promise<CurriculumDraft> {
  const draft = await openDraft(db, actor);
  if (!draft) throw new HttpError(404, "There is no open draft. It may have been published or discarded.");
  expectRevision(draft.revision, revision);
  return draft;
}

export async function updateDraft(db: Database, actor: UserRecord, body: StartBody & { revision: number }): Promise<DraftOverview> {
  const draft = await requireOpen(db, actor, body.revision);
  await touch(db, draft, { title: body.title, note: body.note });
  return draftOverview(db, actor);
}

export async function discardDraft(db: Database, actor: UserRecord, revision: number): Promise<DraftOverview> {
  const draft = await requireOpen(db, actor, revision);
  await touch(db, draft, { status: "discarded" });
  await audit(db, actor, actor.schoolId, "curriculum.draft_discarded", `Draft ${draft.id}`);
  return draftOverview(db, actor);
}

/** Moves a draft to the release that is current now. Changed skills keep the draft's version; where both changed, review starts over. */
export async function updateBase(db: Database, actor: UserRecord, revision: number): Promise<DraftOverview> {
  await requireOpen(db, actor, revision);
  const { draft, rows, base, currentId } = await load(db, actor);
  if (draft.baseReleaseId === currentId) throw new HttpError(409, "This draft already starts from the current release.");
  await ensureReleases(db, [currentId]);
  const next = loadedRelease(currentId)!;
  await Promise.all(rows.map(async (row) => {
    const theirs = contentOf(next.release, row.skillId);
    if (sameContent(theirs, row.content)) return db.draftSkills.delete(row.id);
    // An id that the new release dropped or changed already belongs to a published question.
    const items = row.content.items.map((item) => {
      const published = next.items.get(item.id) ?? base.items.get(item.id);
      return !published || (next.items.has(item.id) && sameItem(published, item)) ? item : { ...item, id: nextVersionId(item.id) };
    });
    const moved = items.some((item, i) => item.id !== row.content.items[i].id);
    if (sameContent(theirs, contentOf(base.release, row.skillId)) && !moved) return;
    await db.draftSkills.put({
      ...row, content: { ...row.content, items }, revision: row.revision + 1, status: "editing", submittedBy: null, submittedAt: null, reviewedBy: null, reviewedAt: null, updatedAt: nowIso(),
      comment: "The published version of this skill changed while the draft was open. Compare them before submitting.",
    });
  }));
  await touch(db, draft, { baseReleaseId: currentId });
  await audit(db, actor, actor.schoolId, "curriculum.draft_updated", `Draft ${draft.id} now starts from release ${currentId}`);
  return draftOverview(db, actor);
}

/* ---------- editing a skill ---------- */

/** Gives every item its lasting id: published content keeps its id, changed content gets a new one, new items get their first. */
function settleItems(open: Open, skillId: string, incoming: ItemDraft[]): ItemDraft[] {
  const mine = open.changed.get(skillId)?.items ?? [];
  const versions = Map.groupBy([...open.base.items.values()].filter((i) => i.skillId === skillId && !open.retired.has(i.id)), (i) => rootId(i.id));
  const seen = new Set<string>();
  return incoming.map((item) => {
    const next: ItemDraft = { ...item, family: item.family.startsWith(`${skillId}:`) ? item.family : `${skillId}:${item.family}` };
    const published = open.base.items.get(item.id);
    let id = item.id;
    if (!(published?.skillId === skillId && sameItem(published, next))) {
      // Back to exactly what is published, or a file imported a second time: no new version is needed.
      const twin = versions.get(rootId(item.id))?.find((i) => sameWording(i, next)) ?? mine.find((i) => !seen.has(i.id) && i.id !== item.id && !mine.some((m) => m.id === item.id) && sameWording(i, next));
      if (twin && !seen.has(twin.id)) id = twin.id;
      else if (published) id = published.skillId === skillId ? nextVersionId(item.id) : newItemId(skillId);
      else if (!mine.some((i) => i.id === item.id)) id = newItemId(skillId);
    }
    if (seen.has(id)) throw new HttpError(400, `Two questions share the id ${id}.`);
    seen.add(id);
    return { ...next, id };
  });
}

function settle(open: Open, skillId: string, content: SkillContent): SkillContent {
  const items = settleItems(open, skillId, content.items);
  const known = open.base.release.misconceptionLabels;
  const elsewhere = new Map([...open.changed].filter(([id]) => id !== skillId).flatMap(([, c]) => Object.entries(c.labels)));
  const labels: Record<string, string> = {};
  for (const code of new Set(items.flatMap((i) => Object.values(i.misconceptions ?? {})))) {
    const label = content.labels[code] ?? elsewhere.get(code);
    if (known[code]) {
      if (content.labels[code] && content.labels[code] !== known[code]) throw new HttpError(400, `The mistake "${code}" already means "${known[code]}". Give the new one its own code.`);
    } else if (!label) throw new HttpError(400, `Describe the mistake "${code}".`);
    else if (elsewhere.has(code) && elsewhere.get(code) !== label) throw new HttpError(400, `Another skill in this draft describes the mistake "${code}" as "${elsewhere.get(code)}".`);
    else labels[code] = label;
  }
  if (content.skill.prerequisites.includes(skillId)) throw new HttpError(400, "A skill cannot be its own prerequisite.");
  const strangers = content.skill.prerequisites.filter((id) => !open.base.skills.has(id));
  if (strangers.length) throw new HttpError(400, `Unknown prerequisite: ${strangers.join(", ")}.`);
  return { skill: content.skill, items, labels };
}

/** Stores an edit. An edit always ends an approval. Returns false when nothing changed. */
async function store(db: Database, actor: UserRecord, open: Open, skillId: string, content: SkillContent): Promise<boolean> {
  const row = open.rows.find((r) => r.skillId === skillId);
  if (sameContent(content, contentOf(open.base.release, skillId))) {
    if (row) await db.draftSkills.delete(row.id);
    return Boolean(row);
  }
  if (row && sameContent(content, row.content) && Object.entries(content.labels).every(([code, label]) => row.content.labels[code] === label)) return false;
  await db.draftSkills.put({
    id: `${open.draft.id}:${skillId}`, draftId: open.draft.id, schoolId: actor.schoolId, skillId, revision: (row?.revision ?? 0) + 1, content, status: "editing",
    // What was approved before has had its second pair of eyes; only the new edit still needs one.
    authors: row && row.status !== "approved" ? [...new Set([...row.authors, actor.id])] : [actor.id],
    submittedBy: null, submittedAt: null, reviewedBy: null, reviewedAt: null, comment: row?.status === "returned" || row?.status === "editing" ? row.comment : null,
    updatedBy: actor.id, updatedAt: nowIso(),
  });
  return true;
}

export async function saveSkill(db: Database, actor: UserRecord, skillId: string, body: { revision: number; content: SkillContent }): Promise<DraftSkillView> {
  const open = await load(db, actor);
  contentIn(open, skillId);
  expectRevision(open.rows.find((r) => r.skillId === skillId)?.revision ?? 0, body.revision);
  if (await store(db, actor, open, skillId, settle(open, skillId, body.content))) await touch(db, open.draft);
  return draftSkill(db, actor, skillId);
}

async function changedRow(db: Database, actor: UserRecord, skillId: string, revision: number) {
  const open = await load(db, actor);
  const row = open.rows.find((r) => r.skillId === skillId);
  if (!row) throw new HttpError(409, "This skill has no changes in the draft.");
  expectRevision(row.revision, revision);
  return { open, row };
}

export async function undoSkill(db: Database, actor: UserRecord, skillId: string, revision: number): Promise<DraftSkillView> {
  const { open, row } = await changedRow(db, actor, skillId, revision);
  await Promise.all([db.draftSkills.delete(row.id), touch(db, open.draft)]);
  await audit(db, actor, actor.schoolId, "curriculum.skill_undone", `${skillId} in draft ${open.draft.id}`);
  return draftSkill(db, actor, skillId);
}

export async function submitSkill(db: Database, actor: UserRecord, skillId: string, revision: number): Promise<DraftSkillView> {
  const { open, row } = await changedRow(db, actor, skillId, revision);
  if (row.status === "submitted" || row.status === "approved") throw new HttpError(409, `This skill is already ${row.status}.`);
  const failing = checkSkill(open.composed, skillId, row.content, open.retired).filter((c) => !c.passed);
  if (failing.length) throw new HttpError(409, `Fix this before review: ${failing.map((c) => c.detail).join("; ")}.`);
  await Promise.all([
    db.draftSkills.put({ ...row, revision: row.revision + 1, status: "submitted", submittedBy: actor.id, submittedAt: nowIso(), reviewedBy: null, reviewedAt: null, comment: null }),
    touch(db, open.draft), audit(db, actor, actor.schoolId, "curriculum.skill_submitted", `${skillId} in draft ${open.draft.id}`),
  ]);
  return draftSkill(db, actor, skillId);
}

export async function reviewSkill(db: Database, actor: UserRecord, skillId: string, body: z.infer<typeof reviewBody>): Promise<DraftSkillView> {
  const { open, row } = await changedRow(db, actor, skillId, body.revision);
  if (row.status !== "submitted") throw new HttpError(409, "This skill is not waiting for review.");
  if (row.authors.includes(actor.id)) throw new HttpError(403, "You worked on this skill, so someone else has to review it.");
  const approved = body.decision === "approve";
  await Promise.all([
    db.draftSkills.put({ ...row, revision: row.revision + 1, status: approved ? "approved" : "returned", reviewedBy: actor.id, reviewedAt: nowIso(), comment: body.comment || null }),
    touch(db, open.draft), audit(db, actor, actor.schoolId, approved ? "curriculum.skill_approved" : "curriculum.skill_returned", `${skillId} in draft ${open.draft.id}`),
  ]);
  return draftSkill(db, actor, skillId);
}

/* ---------- files ---------- */

export async function exportDraft(db: Database, actor: UserRecord, scope: "all" | "changed"): Promise<DraftFile> {
  const open = await load(db, actor);
  const ids = open.composed.skills.map((s) => s.id).filter((id) => scope === "all" || open.changed.has(id));
  if (!ids.length) throw new HttpError(409, "This draft has no changed skills to export.");
  await audit(db, actor, actor.schoolId, "curriculum.draft_exported", `Draft ${open.draft.id}, ${ids.length} skill(s) with answer keys`);
  return { format: FILE_FORMAT, version: 1, title: open.draft.title, baseReleaseId: open.draft.baseReleaseId, skills: ids.map((id) => ({ id, ...contentIn(open, id) })) };
}

const PROBLEMS_SHOWN = 50;

/** Every problem in the file with the place it is in, e.g. "ratio-scale, question 12, prompt". */
export function readDraftFile(text: string): { file: DraftFile } | { problems: ImportProblem[] } {
  const wholeFile = (message: string) => ({ problems: [{ where: "File", message }] });
  if (Buffer.byteLength(text) > MAX_IMPORT_BYTES) return wholeFile(`The file is larger than ${MAX_IMPORT_BYTES / 1_000_000} MB.`);
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return wholeFile("This is not valid JSON.");
  }
  const parsed = draftFileSchema.safeParse(json);
  if (!parsed.success) {
    const rows = (json as { skills?: { id?: unknown }[] } | null)?.skills;
    return {
      problems: parsed.error.issues.map(({ path, message }) => {
        if (path[0] !== "skills" || typeof path[1] !== "number") return { where: path.join(".") || "File", message };
        const id = rows?.[path[1]]?.id;
        const rest = path[2] === "items" && typeof path[3] === "number" ? [`question ${path[3] + 1}`, ...path.slice(4)] : path.slice(2);
        return { where: [typeof id === "string" ? id.slice(0, 80) : `Skill ${path[1] + 1}`, ...rest.map((p) => (typeof p === "number" ? p + 1 : String(p)))].join(", "), message };
      }),
    };
  }
  const ids = parsed.data.skills.map((s) => s.id);
  const twice = ids.filter((id, i) => ids.indexOf(id) !== i);
  return twice.length ? { problems: twice.map((id) => ({ where: id, message: "This skill is in the file twice." })) } : { file: parsed.data };
}

/** All or nothing: a file with one bad row changes nothing. */
export async function importDraft(db: Database, actor: UserRecord, revision: number, read: ReturnType<typeof readDraftFile>): Promise<ImportResult> {
  await requireOpen(db, actor, revision);
  const fail = (problems: ImportProblem[]): ImportResult => ({ imported: [], unchanged: 0, problems: problems.slice(0, PROBLEMS_SHOWN), totalProblems: problems.length });
  if ("problems" in read) return fail(read.problems);
  const open = await load(db, actor);
  const problems: ImportProblem[] = [];
  const settled = new Map<string, SkillContent>();
  for (const { id, ...content } of read.file.skills) {
    try {
      if (!open.base.skills.has(id)) throw new HttpError(400, "This skill is not in the release the draft starts from.");
      // Earlier skills of the file count too, so two of them cannot give one mistake code two meanings.
      settled.set(id, settle({ ...open, changed: new Map([...open.changed, ...settled]) }, id, content));
    } catch (error) {
      if (!(error instanceof HttpError)) throw error;
      problems.push({ where: id, message: error.message });
    }
  }
  if (problems.length) return fail(problems);
  const imported = (await Promise.all([...settled].map(async ([id, content]) => ((await store(db, actor, open, id, content)) ? [id] : [])))).flat();
  if (imported.length) {
    await Promise.all([touch(db, open.draft), audit(db, actor, actor.schoolId, "curriculum.draft_imported", `${imported.length} skill(s) into draft ${open.draft.id}`)]);
  }
  return { imported, unchanged: settled.size - imported.length, problems: [], totalProblems: 0 };
}

/* ---------- publishing ---------- */

/** The release that ships with the app has no record in the memory store until something follows it. */
const shippedRecord = (release: CurriculumRelease): ReleaseRecord => ({
  id: release.id, title: release.title, framework: release.framework, status: "published", publishedAt: release.publishedAt, publishedBy: null,
  baseReleaseId: null, note: "", validation: validateRelease(release), retirements: [],
});

/** Everyone who publishes or retires writes this one row, so of two at once the second starts over and sees the first. */
async function moveHead(db: Database, releaseId: string) {
  const head = await db.curriculumHead.get("current");
  await db.curriculumHead.put({ id: "current", releaseId, revision: (head?.revision ?? 0) + 1 });
}

/** Refresh the registry once this has committed, so this server serves the new release at once. */
export async function publishDraft(db: Database, actor: UserRecord, revision: number): Promise<{ releaseId: string }> {
  requirePublisher(actor);
  await requireOpen(db, actor, revision);
  const open = await load(db, actor);
  const { draft, base, rows, composed, currentId } = open;
  const checks = validateDraft(composed, open.changed, open.retired);
  const blockers = blockersOf(open, actor, checks);
  if (blockers.length) throw new HttpError(409, `This draft cannot be published. ${blockers.join(" ")}`);
  if (rows.some((r) => r.reviewedBy && r.authors.includes(r.reviewedBy))) throw new HttpError(409, "A changed skill has no independent approval.");

  // Never earlier than the release before it, whatever the clocks say.
  const publishedAt = new Date(Math.max(Date.now(), Date.parse(base.release.publishedAt) + 1)).toISOString();
  const id = newId(`rel-${publishedAt.slice(0, 10)}`).slice(0, 23);
  const record: ReleaseRecord = {
    id, title: draft.title, framework: base.release.framework, status: "draft", publishedAt: null, publishedBy: null, baseReleaseId: currentId, note: draft.note, validation: [], retirements: [],
  };
  if (!open.releases.some((r) => r.id === currentId)) await db.releases.put(shippedRecord(base.release));
  await db.releases.put(record);
  await db.releaseContents.put({ id, framework: record.framework, skills: composed.skills, items: composed.items, misconceptionLabels: composed.misconceptionLabels });
  await db.releases.put({ ...record, status: "published", publishedAt, publishedBy: actor.id, validation: checks });
  await moveHead(db, id);
  await touch(db, draft, { status: "published", publishedReleaseId: id });
  await audit(db, actor, actor.schoolId, "curriculum.published", `Release ${id} for all schools: ${rows.length} skill(s) changed since ${currentId}`);
  return { releaseId: id };
}

const RETIRED_EFFECT: Partial<Record<string, string>> = {
  check: "Its check form is no longer given until a replacement is published.",
  retention: "New follow-up checks for this skill pause until a replacement is published.",
};

/**
 * Withdraws a faulty item from the current release at once. New work no longer uses it; sessions that already hold it
 * finish as they started, and past scores stay. Refresh the registry once this has committed.
 */
export async function retireItem(db: Database, actor: UserRecord, itemId: string, { reason }: z.infer<typeof retireBody>): Promise<{ effect: string }> {
  requirePublisher(actor);
  const currentId = await servedId(db);
  await ensureReleases(db, [currentId]);
  const { release, items } = loadedRelease(currentId)!;
  const item = items.get(itemId);
  if (!item) throw new HttpError(404, "That question is not in the current release.");
  const record = (await db.releases.get(currentId)) ?? shippedRecord(release);
  const gone = new Set(record.retirements.map((r) => r.itemId));
  if (gone.has(itemId)) throw new HttpError(409, "This question is already retired.");
  const left = [...items.values()].filter((i) => i.skillId === item.skillId && i.pool === item.pool && i.id !== itemId && !gone.has(i.id)).length;
  if (item.pool === "practice" && left < PRACTICE_REQUIRED) {
    throw new HttpError(409, `A lesson needs ${PRACTICE_REQUIRED} practice questions and only ${left} would be left. Publish a replacement instead.`);
  }
  await db.releases.put({ ...record, retirements: [...record.retirements, { itemId, reason, at: nowIso(), by: actor.id }] });
  await moveHead(db, currentId);
  await audit(db, actor, actor.schoolId, "curriculum.item_retired", `${itemId} for all schools: ${reason}`);
  const rest = release.items.filter((i) => i.id !== itemId && !gone.has(i.id));
  const short = validateRelease({ ...release, items: rest }).some((c) => !c.passed);
  return { effect: `${RETIRED_EFFECT[item.pool] ?? "New work no longer uses it."}${short ? " The next release needs a replacement for it before it can be published." : ""}` };
}

/* ---------- history ---------- */

async function published(db: Database): Promise<ReleaseRecord[]> {
  const rows = (await db.releases.list()).filter((r) => r.status !== "draft");
  const current = loadedRelease()!.release;
  if (!rows.some((r) => r.id === current.id)) rows.push(shippedRecord(current));
  return rows.sort((a, b) => b.publishedAt!.localeCompare(a.publishedAt!));
}

export async function releaseHistory(db: Database, actor: UserRecord): Promise<ReleaseSummary[]> {
  const [rows, currentId] = await Promise.all([published(db), servedId(db)]);
  const nameOf = await names(db, actor, rows.map((r) => r.publishedBy));
  return rows.map((r) => ({
    id: r.id, title: r.title, note: r.note, publishedAt: r.publishedAt!, baseReleaseId: r.baseReleaseId, current: r.id === currentId, validation: r.validation,
    publishedBy: r.publishedBy ? nameOf(r.publishedBy) : r.baseReleaseId ? "Removed account" : "Supplied with Keystone",
    retirements: r.retirements.map(({ itemId, reason, at }) => ({ itemId, reason, at })),
  }));
}

/** Both as they were published. Later retirements are listed with the release and are not an edit. */
export async function compareReleases(db: Database, fromId: string, toId: string): Promise<ReleaseComparison> {
  const rows = await published(db);
  const [from, to] = [fromId, toId].map((id) => rows.find((r) => r.id === id));
  if (!from || !to) throw new HttpError(404, "That release was not found.");
  await ensureReleases(db, [fromId, toId]);
  const whole = (id: string) => {
    const { release, items } = loadedRelease(id)!;
    return { ...release, items: [...items.values()] };
  };
  return { from: { id: from.id, title: from.title }, to: { id: to.id, title: to.title }, ...diffReleases(whole(fromId), whole(toId)) };
}
