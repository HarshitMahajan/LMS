/**
 * The curriculum this process serves. Services read it synchronously; `refreshCurriculum` brings it up to date before a
 * request, and `ensureReleases` loads an older release when a session is pinned to it. Without a stored release (memory
 * store, or a database that was never seeded) the release in the code is served.
 *
 * Every server instance looks at one small row at most once per FRESH_MS, so a publish reaches all of them within that
 * time. Until then an instance may serve the earlier release, which is harmless: sessions name their release, and the
 * other instances load it on demand.
 */
import type { CurriculumRelease, Item, Skill } from "@/domain/curriculum";
import { logError } from "../log";
import type { Database, Repository } from "../store/repository";
import type { ReleaseContent, ReleaseRecord } from "../store/types";
import { codeRelease } from "./code-release";

const FRESH_MS = 5_000;

export interface LoadedRelease {
  /** `items` holds what may still be served: retired items are left out. */
  release: CurriculumRelease;
  skills: Map<string, Skill>;
  /** Every item, retired ones included, so history stays readable. */
  items: Map<string, Item>;
  pools: Map<string, Item[]>;
  retired: ReadonlySet<string>;
}

interface State {
  repository: Repository | null;
  /** Null while the code release is served. */
  current: LoadedRelease | null;
  stamp: string;
  contents: Map<string, LoadedRelease>;
  checkedAt: number;
  checking: Promise<void> | null;
}
const empty = (repository: Repository | null): State => ({ repository, current: null, stamp: "", contents: new Map(), checkedAt: 0, checking: null });

/** On globalThis because bundles may hold several copies of this module. */
const holder = globalThis as typeof globalThis & { keystoneCurriculum?: State };
const state = () => (holder.keystoneCurriculum ??= empty(null));

function index(release: CurriculumRelease, retired: ReadonlySet<string> = new Set()): LoadedRelease {
  const active = retired.size ? { ...release, items: release.items.filter((i) => !retired.has(i.id)) } : release;
  const pools = new Map<string, Item[]>();
  for (const item of active.items) {
    const key = `${item.skillId}|${item.pool}`;
    const pool = pools.get(key);
    if (pool) pool.push(item);
    else pools.set(key, [item]);
  }
  return { release: active, retired, pools, skills: new Map(release.skills.map((s) => [s.id, s])), items: new Map(release.items.map((i) => [i.id, i])) };
}
const fromCode = index(codeRelease);

function assemble(id: string, meta: ReleaseRecord | undefined, content: ReleaseContent | undefined): LoadedRelease | null {
  const retired = new Set(meta?.retirements.map((r) => r.itemId));
  if (!content) return id === codeRelease.id ? (retired.size ? index(codeRelease, retired) : fromCode) : null;
  return index({
    id, title: meta?.title ?? id, publishedAt: meta?.publishedAt ?? "", framework: content.framework,
    skills: content.skills, items: content.items, misconceptionLabels: content.misconceptionLabels,
  }, retired);
}

async function check(at: State, repository: Repository) {
  await repository.transaction(async (db) => {
    const head = await db.curriculumHead.get("current");
    const stamp = head ? `${head.releaseId}@${head.revision}` : "";
    if (stamp === at.stamp) return;
    if (!head) return void (at.current = null, at.stamp = stamp);
    // A retirement changes the stamp but not the content, which is by far the larger part.
    const known = at.contents.get(head.releaseId);
    const [meta, content] = await Promise.all([
      db.releases.get(head.releaseId),
      known ? { ...known.release, items: [...known.items.values()] } : db.releaseContents.get(head.releaseId),
    ]);
    const loaded = assemble(head.releaseId, meta, content);
    if (!loaded) throw new Error(`The current release ${head.releaseId} is not stored.`);
    at.contents.set(head.releaseId, loaded);
    at.current = loaded;
    at.stamp = stamp;
  });
  at.checkedAt = Date.now();
}

/** Call before a request reads the curriculum. Usually costs nothing; at most one small query, shared by requests in flight. */
export async function refreshCurriculum(repository: Repository, force = false): Promise<void> {
  let now = state();
  // Tests and tools may switch stores within one process.
  if (now.repository !== repository) now = holder.keystoneCurriculum = empty(repository);
  if (now.checking) {
    await now.checking;
    if (!force) return;
  }
  if (!force && now.checkedAt && Math.abs(Date.now() - now.checkedAt) < FRESH_MS) return;
  now.checking ??= check(now, repository).finally(() => { now.checking = null; });
  try {
    await now.checking;
  } catch (error) {
    // With a release in hand the request can go on; without one it would pin new work to the wrong release.
    if (!now.checkedAt) throw error;
    logError("curriculum.refresh_failed", error);
  }
}

/** Loads releases that sessions or drafts are pinned to. Published content never changes, so once is enough. */
export async function ensureReleases(db: Database, ids: (string | null | undefined)[]): Promise<void> {
  const { contents } = state();
  const missing = [...new Set(ids)].filter((id): id is string => Boolean(id) && !contents.has(id!));
  await Promise.all(missing.map(async (id) => {
    const [meta, content] = await Promise.all([db.releases.get(id), db.releaseContents.get(id)]);
    const loaded = assemble(id, meta, content);
    if (loaded) contents.set(id, loaded);
  }));
}

/**
 * For history. A lesson can span two releases (practice in one, its check in the next), so naming the session's release
 * is not always enough. The rest are only loaded when an item is really missing.
 */
export async function ensureItems(db: Database, itemIds: string[], releaseIds: (string | null | undefined)[]): Promise<void> {
  await ensureReleases(db, releaseIds);
  if (itemIds.every((id) => findItem(id))) return;
  await ensureReleases(db, (await db.releases.list()).filter((r) => r.status !== "draft").map((r) => r.id));
}

export const currentRelease = (): LoadedRelease => state().current ?? fromCode;

/** A release by id, if this process has it. Without an id, the current one. */
export function loadedRelease(id?: string | null): LoadedRelease | undefined {
  const now = currentRelease();
  if (!id || now.release.id === id) return now;
  return state().contents.get(id) ?? (id === codeRelease.id ? fromCode : undefined);
}

/** The pinned version when a release is named, otherwise the current one, otherwise any this process knows. */
function find<T>(pick: (from: LoadedRelease) => T | undefined, releaseId?: string | null): T | undefined {
  const pinned = releaseId ? loadedRelease(releaseId) : undefined;
  const direct = (pinned && pick(pinned)) ?? pick(currentRelease());
  if (direct) return direct;
  for (const other of [...state().contents.values()].reverse()) {
    const found = pick(other);
    if (found) return found;
  }
  return pick(fromCode);
}
export const findSkill = (id: string, releaseId?: string | null) => find((r) => r.skills.get(id), releaseId);
export const findItem = (id: string, releaseId?: string | null) => find((r) => r.items.get(id), releaseId);
