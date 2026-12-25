/** The authoring workflow through the real routes. Runs on memory, and on Postgres under `npm run test:pg`. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as exportRoute from "@/app/api/curriculum/draft/export/route";
import * as compareRoute from "@/app/api/curriculum/releases/compare/route";
import * as catalogRoute from "@/app/api/curriculum/route";
import * as publishedSkillRoute from "@/app/api/curriculum/skills/[id]/route";
import * as checkRoute from "@/app/api/practice/[slug]/check/route";
import * as practiceRoute from "@/app/api/practice/[slug]/route";
import { skillContentSchema, type DraftFile, type ItemDraft, type ReleaseComparison } from "@/domain/authoring";
import type { Curriculum, CurriculumSkill, PracticeSet } from "@/domain/contracts";
import { codeRelease } from "@/server/curriculum/code-release";
import { contentOf, rootId, toItemDraft } from "@/server/curriculum/compare";
import { publicSets } from "@/server/curriculum/public";
import { refreshCurriculum } from "@/server/curriculum/registry";
import { getItem, getSkill, release, skillItems } from "@/server/curriculum/release";
import * as service from "@/server/services/authoring";
import { getRepository } from "@/server/store";
import type { Database, Repository } from "@/server/store/repository";
import type { UserRecord } from "@/server/store/types";
import { call, expectNoKeys, resetDemo, signIn, student } from "../server/helpers";
import { curriculumUser, publishEdit, reword, type CurriculumUser } from "./helpers";

const SKILL = "ratio-scale";
let author: CurriculumUser;
let reviewer: CurriculumUser;

beforeEach(async () => {
  expect((await resetDemo()).status).toBe(200);
  author = curriculumUser(await signIn("usr-curriculum"));
  reviewer = curriculumUser(await signIn("usr-curriculum-2"));
});
afterEach(() => { vi.unstubAllEnvs(); });

const actions = async () => (await getRepository().transaction((db) => db.audit.list())).map((a) => a.action);
const person = async (id: string) => (await getRepository().transaction((db) => db.users.get(id)))!;

/** Curriculum staff of a school that is not the demo. */
const outsider = (id: string): UserRecord => ({
  id, schoolId: "sch-elsewhere", name: "Noor Aziz", role: "curriculum", email: `${id}@example.test`, grade: null, externalId: null, active: true, accommodations: [],
});
const inOtherSchool = <T>(fn: (db: Database) => Promise<T>) => getRepository().transaction(async (db) => { await db.scope("sch-elsewhere"); return fn(db); });
async function addOtherSchool(...people: UserRecord[]) {
  await getRepository().transaction((db) => db.schools.put({ id: "sch-elsewhere", name: "Elsewhere", timeZone: "America/New_York" }));
  await inOtherSchool(async (db) => { for (const p of people) await db.users.put(p); });
}

describe("draft", () => {
  it("accepts every published skill as it stands", () => {
    for (const { id } of codeRelease.skills) {
      const parsed = skillContentSchema.safeParse(contentOf(codeRelease, id));
      expect(parsed.error?.issues[0], id).toBeUndefined();
      expect(parsed.data, id).toEqual(contentOf(codeRelease, id));
    }
  });

  it("starts once per school and only for curriculum staff", async () => {
    expect((await author.draft()).data).toMatchObject({ draft: null, otherReviewers: 1, publishing: { allowed: true } });
    const started = await author.start();
    expect(started.data.draft).toMatchObject({ baseReleaseId: release.id, outdated: false, createdBy: "Marcus Bell", blockers: ["Nothing has changed yet."] });
    expect(await reviewer.start()).toMatchObject({ status: 409 });
    const item = skillItems(SKILL, "check")[0].id;
    for (const id of ["usr-teacher", "usr-admin", "usr-safety", "stu-ana"]) {
      const other = curriculumUser(await signIn(id));
      const refusals = await Promise.all([
        other.draft(), other.start(), other.discard(1), other.updateBase(1), other.skill(SKILL), other.preview(SKILL), other.submit(SKILL, 1), other.undo(SKILL, 1),
        other.review(SKILL, 1, "approve"), other.publish(1), other.retire(item), other.history(), other.import(1, "{}"), call(exportRoute.GET, { cookie: other.cookie }),
        call(compareRoute.GET, { cookie: other.cookie }),
      ]);
      expect(refusals.map((r) => r.status), id).toEqual(refusals.map(() => 403));
    }
    expect((await curriculumUser("").draft()).status).toBe(401);
    const gone = await author.discard(started.data.draft!.revision);
    expect(gone.data.draft).toBeNull();
    expect((await author.skill(SKILL)).status).toBe(404);
  });

  it("gives changed content a new id, keeps the rest, and drops the change when it is taken back", async () => {
    await author.start();
    const before = (await author.skill(SKILL)).data.content;
    const saved = await author.edit(SKILL, (c) => {
      c.items[0] = reword(c.items[0]);
      c.items.push({ ...c.items[1], id: "", prompt: "A brand new question?", family: "brand-new" });
    });
    const [first, second] = saved.content.items;
    expect(rootId(first.id)).toBe(rootId(before.items[0].id));
    expect(first.id).toMatch(/\.r[0-9a-z]{6}$/);
    expect(second).toEqual(before.items[1]);
    expect(saved.content.items.at(-1)).toMatchObject({ id: expect.stringMatching(/^ratio-scale-n[0-9a-z]{6}$/), family: "ratio-scale:brand-new" });
    expect(saved).toMatchObject({ status: "editing", revision: 1, review: { authors: ["Marcus Bell"] } });
    expect(saved.changes!.items.map((i) => i.kind)).toEqual(["edited", "added"]);
    // The draft is not served to anyone.
    expect(getItem(first.id)).toBeUndefined();
    expect(getItem(before.items[0].id)!.prompt).toBe(before.items[0].prompt);

    // A second edit of the same draft question keeps the id it was given.
    const again = await author.edit(SKILL, (c) => { c.items[0].explanation = "Another explanation."; });
    expect(again.content.items[0].id).toBe(first.id);

    const restored = await author.save(SKILL, again.revision, before);
    expect(restored.data).toMatchObject({ status: "unchanged", revision: 0, changes: null });
  });

  it("refuses broken content and says where the problem is", async () => {
    await author.start();
    const { data } = await author.skill(SKILL);
    const attempt = async (change: (c: typeof data.content) => void) => {
      const content = structuredClone(data.content);
      change(content);
      const { status, data: body } = await author.save(SKILL, 0, content);
      return `${status} ${body.error}`;
    };
    const whole = (item: ItemDraft, answer: string): ItemDraft => ({ ...item, responseType: "whole_number", choices: undefined, misconceptions: undefined, answer });
    expect(await attempt((c) => { c.items[0].prompt = ""; })).toMatch(/^400 content\.items\.0\.prompt/);
    expect(await attempt((c) => { c.items[0] = whole(c.items[0], "three"); })).toMatch(/^400 content\.items\.0\.answer/);
    expect(await attempt((c) => { c.items[0] = { ...whole(c.items[0], "4"), misconceptions: { "99": "never-described" } }; })).toMatch(/^400 Describe the mistake/);
    expect(await attempt((c) => { c.skill.prerequisites = [SKILL]; })).toMatch(/^400 .*own prerequisite/);
    expect(await attempt((c) => { c.skill.prerequisites = ["astrology"]; })).toMatch(/^400 Unknown prerequisite/);
    expect(await attempt((c) => { Object.assign(c.items[0], { skillId: "unit-rate" }); })).toMatch(/^400/);
    expect((await author.skill("astrology")).status).toBe(404);
  });

  it("never lets one author overwrite another", async () => {
    await author.start();
    const { data } = await author.skill(SKILL);
    const mine = structuredClone(data.content);
    const theirs = structuredClone(data.content);
    mine.skill.objective = "Scale a ratio up and down with care.";
    theirs.skill.objective = "Scale a ratio with a table of values.";
    const results = await Promise.all([author.save(SKILL, 0, mine), reviewer.save(SKILL, 0, theirs)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const kept = results.find((r) => r.status === 200)!.data;
    expect(results.find((r) => r.status === 409)!.data.error).toContain("changed since you opened it");
    expect((await author.skill(SKILL)).data.content.skill.objective).toBe(kept.content.skill.objective);

    // Two people on different skills do not get in each other's way.
    const both = await Promise.all([
      author.edit("unit-rate", (c) => { c.skill.lesson.keyIdea = "Divide to find the amount for one."; }),
      reviewer.edit("ratio-table", (c) => { c.skill.lesson.keyIdea = "Every row shows the same ratio."; }),
    ]);
    expect(both.map((v) => v.status)).toEqual(["editing", "editing"]);
    expect((await author.draft()).data.draft!.skills.filter((s) => s.status !== "unchanged")).toHaveLength(3);
  });

  it("shows a preview without any part of the key", async () => {
    await author.start();
    await author.edit(SKILL, (c) => { c.items[0] = reword(c.items[0]); });
    const { data } = await author.preview(SKILL);
    expectNoKeys(data);
    for (const item of data.items) expect(Object.keys(item).filter((k) => k !== "choices").sort()).toEqual(["form", "id", "pool", "prompt", "responseType"]);
    for (const choice of data.items.flatMap((i) => i.choices ?? [])) expect(Object.keys(choice).sort()).toEqual(["id", "label"]);
    expect(data.items[0].prompt).toContain("Take your time.");
  });
});

describe("review", () => {
  it("needs a different person, and a later change ends the approval", async () => {
    await author.start();
    let view = await author.edit(SKILL, (c) => { c.items[0] = reword(c.items[0]); });
    expect((await reviewer.review(SKILL, view.revision, "approve")).status).toBe(409); // not submitted yet
    view = await author.submitted(SKILL);
    expect(view.review.blocked).toContain("Ines Duarte");
    expect(await author.review(SKILL, view.revision, "approve")).toMatchObject({ status: 403 });
    expect((await reviewer.review(SKILL, view.revision, "return")).status).toBe(400); // no comment
    const back = await reviewer.review(SKILL, view.revision, "return", "Say which ratio to scale.");
    expect(back.data).toMatchObject({ status: "returned", review: { comment: "Say which ratio to scale." } });
    expect((await author.draft()).data.draft!.blockers.join(" ")).toContain("sent back");

    await author.edit(SKILL, (c) => { c.items[0].prompt += " Scale 2 to 3."; });
    await author.submitted(SKILL);
    expect((await reviewer.approved(SKILL)).status).toBe("approved");
    expect((await author.draft()).data.draft!.blockers).toEqual([]);

    view = await author.edit(SKILL, (c) => { c.items[0].prompt += " Show your work."; });
    expect(view).toMatchObject({ status: "editing", review: { reviewedBy: null } });
    const { data } = await author.draft();
    expect(await author.publish(data.draft!.revision)).toMatchObject({ status: 409 });
    expect(await actions()).toEqual(expect.arrayContaining(["curriculum.draft_started", "curriculum.skill_submitted", "curriculum.skill_returned", "curriculum.skill_approved"]));
  });

  it("explains what to do when nobody else can review", async () => {
    const second = await person("usr-curriculum-2");
    await getRepository().transaction((db) => db.users.put({ ...second, active: false }));
    expect((await author.draft()).data.otherReviewers).toBe(0);
    await author.start();
    await author.edit(SKILL, (c) => { c.items[0] = reword(c.items[0]); });
    expect((await author.submitted(SKILL)).review).toMatchObject({ canReview: false, blocked: expect.stringContaining("add a second curriculum person") });
  });

  it("warns before a reviewer becomes an author, and then blocks both", async () => {
    await author.start();
    await author.edit(SKILL, (c) => { c.items[0] = reword(c.items[0]); });
    expect((await reviewer.skill(SKILL)).data.coauthorWarning).toContain("Marcus Bell");
    await reviewer.edit(SKILL, (c) => { c.items[1] = reword(c.items[1]); });
    const view = await author.submitted(SKILL);
    expect(view.review.blocked).toContain("Everyone with the curriculum role");
    for (const someone of [author, reviewer]) expect((await someone.review(SKILL, view.revision, "approve")).status).toBe(403);
  });

  it("does not take a skill that fails its own checks", async () => {
    await author.start();
    const view = await author.edit(SKILL, (c) => { c.items = c.items.filter((i) => i.form !== "B"); });
    expect(view.checks.some((c) => !c.passed)).toBe(true);
    const refused = await author.submit(SKILL, view.revision);
    expect(refused.status).toBe(409);
    expect(refused.data.error).toContain("Fix this before review");
    expect((await author.undo(SKILL, view.revision)).data).toMatchObject({ status: "unchanged", changes: null });
  });
});

describe("publishing", () => {
  it("lets work that started before a publish finish on its own questions", async () => {
    const [ana, devon] = await Promise.all(["stu-ana", "stu-devon"].map(async (id) => student(await signIn(id))));
    const [lesson, check] = await Promise.all([ana, devon].map(async (s) => s.session((await s.today()).sessionId!)));
    expect([lesson.phase, check.phase]).toEqual(["practice", "check"]);
    const before = release.id;
    const stored = (id: string) => getRepository().transaction((db) => db.sessions.get(id));
    const skills = [(await stored(lesson.id))!.skillId!, (await stored(check.id))!.skillId!];

    expect((await author.start()).status).toBe(200);
    // Every question of both skills is reworded, and their order is turned around.
    for (const id of skills) {
      await author.edit(id, (c) => { c.items = c.items.map(reword).reverse(); });
      await author.submitted(id);
      await reviewer.approved(id);
    }
    const published = await author.published();
    expect(release.id).toBe(published);
    expect(published).not.toBe(before);

    expect((await ana.session(lesson.id)).item).toEqual(lesson.item);
    const practised = await ana.practise(await ana.session(lesson.id));
    // A form chosen from now on comes from the new release.
    const fresh = await ana.advance(practised.id);
    expect(fresh.phase).toBe("check");
    for (const item of fresh.items) expect(item.prompt).toContain("Take your time.");
    expect((await stored(fresh.id))!.releaseId).toBe(published);
    expect((await ana.submit((await ana.answer(fresh, 5)).id)).result).toMatchObject({ outcome: "validated" });

    const same = await devon.session(check.id);
    expect(same.items).toEqual(check.items);
    const { result } = await devon.submit((await devon.answer(same, 5)).id);
    expect(result).toMatchObject({ outcome: "validated" });
    expect((await stored(check.id))!.releaseId).toBe(before);
  });

  it("is refused without permission, with an old revision, or twice", async () => {
    await author.start();
    await author.edit(SKILL, (c) => { c.items[0] = reword(c.items[0]); });
    await author.submitted(SKILL);
    await reviewer.approved(SKILL);
    const revision = (await author.draft()).data.draft!.revision;

    const actor = await person("usr-curriculum");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DEMO_MODE", "");
    expect(service.publishing(actor).allowed).toBe(false);
    await expect(getRepository().transaction(async (db) => { await db.scope(actor.schoolId); return service.publishDraft(db, actor, revision); }))
      .rejects.toMatchObject({ status: 403, message: expect.stringContaining("usr-curriculum") });
    vi.stubEnv("CURRICULUM_PUBLISHERS", "someone-else, usr-curriculum");
    expect(service.publishing(actor).allowed).toBe(true);
    expect(service.publishing({ ...actor, role: "school_admin" }).allowed).toBe(false);
    vi.unstubAllEnvs();

    expect((await author.publish(revision - 1)).status).toBe(409);
    const both = await Promise.all([author.publish(revision), reviewer.publish(revision)]);
    const refused = both.filter((r) => r.status !== 200);
    expect(refused).toHaveLength(1);
    expect([404, 409]).toContain(refused[0].status);
    expect((await author.history()).data.filter((r) => r.current)).toHaveLength(1);
    expect((await author.draft()).data.draft).toBeNull();
    expect((await actions()).filter((a) => a === "curriculum.published")).toHaveLength(1);
  });

  it("does not let a school outside the demo publish for everyone", async () => {
    const actor = outsider("usr-elsewhere");
    await addOtherSchool(actor);
    const { draft } = await inOtherSchool((db) => service.startDraft(db, actor, { title: "Our own draft", note: "" }));
    await expect(inOtherSchool((db) => service.publishDraft(db, actor, draft!.revision))).rejects.toMatchObject({ status: 403 });
    await expect(inOtherSchool((db) => service.retireItem(db, actor, skillItems(SKILL, "check")[0].id, { reason: "Because" }))).rejects.toMatchObject({ status: 403 });
    // Drafts stay inside the school that writes them.
    expect((await author.draft()).data.draft).toBeNull();
  });

  it("records who, when and the checks, and shows what changed", async () => {
    const before = release.id;
    const slug = publicSets()[0].slug;
    const skillId = publicSets()[0].skill.id;
    const asked = publicSets()[0].items[0].id;
    const id = await publishEdit(author, reviewer, skillId, (c) => {
      const at = c.items.findIndex((i) => i.id === asked);
      c.items[at] = reword(c.items[at]);
      c.skill.shortName = "a fresh short name";
    });
    const [latest, previous] = (await reviewer.history()).data;
    expect(latest).toMatchObject({ id, current: true, publishedBy: "Marcus Bell", baseReleaseId: before });
    expect(latest.validation.length).toBeGreaterThan(5);
    expect(latest.validation.every((v) => v.passed)).toBe(true);
    expect(previous).toMatchObject({ id: before, current: false });

    const { data } = await call<ReleaseComparison>(compareRoute.GET, { cookie: author.cookie, query: `?from=${before}&to=${id}` });
    expect(data.skills).toHaveLength(1);
    expect(data.skills[0]).toMatchObject({ skillId, kind: "edited", reordered: false });
    expect(data.skills[0].fields.map((f) => f.field)).toEqual(["Short name"]);
    expect(data.skills[0].items).toEqual([expect.objectContaining({ kind: "edited", previousId: asked, fields: [expect.objectContaining({ field: "Question" })] })]);
    expect((await call(compareRoute.GET, { cookie: author.cookie, query: "?from=nope&to=nope" })).status).toBe(404);
    expect((await call<Curriculum>(catalogRoute.GET, { cookie: author.cookie })).data.releaseId).toBe(id);

    // The public pages follow, and someone who still has the old page open gets an answer.
    const set = (await call<PracticeSet, { slug: string }>(practiceRoute.GET, { params: { slug } })).data;
    expect(set.items.filter((i) => i.prompt.includes("Take your time."))).toHaveLength(1);
    const late = await call<{ correct: boolean }, { slug: string }>(checkRoute.POST, { params: { slug }, body: { itemId: asked, answer: getItem(asked)!.answer } });
    expect(late.data).toMatchObject({ correct: true });
  });

  it("moves a draft that was overtaken by another release, and asks for review again where both changed", async () => {
    await author.start("Overtaken");
    for (const id of [SKILL, "unit-rate"]) {
      await author.edit(id, (c) => { c.items[0] = reword(c.items[0]); });
      await author.submitted(id);
      await reviewer.approved(id);
    }

    // Another school publishes a different version of one of the two skills.
    const [writer, second] = [outsider("usr-elsewhere"), outsider("usr-elsewhere-2")];
    await addOtherSchool(writer, second);
    vi.stubEnv("CURRICULUM_PUBLISHERS", writer.id);
    await inOtherSchool(async (db) => {
      await service.startDraft(db, writer, { title: "Theirs", note: "" });
      const content = structuredClone((await service.draftSkill(db, writer, SKILL)).content);
      content.items[0].prompt += " Their wording.";
      const saved = await service.saveSkill(db, writer, SKILL, { revision: 0, content });
      const sent = await service.submitSkill(db, writer, SKILL, saved.revision);
      await service.reviewSkill(db, second, SKILL, { revision: sent.revision, decision: "approve", comment: "" });
      await service.publishDraft(db, writer, (await service.draftOverview(db, writer)).draft!.revision);
    });
    await refreshCurriculum(getRepository(), true);

    const { data } = await author.draft();
    expect(data.draft).toMatchObject({ outdated: true });
    expect((await author.publish(data.draft!.revision)).data.error).toContain("newer release");
    const moved = (await author.updateBase(data.draft!.revision)).data.draft!;
    expect(moved.outdated).toBe(false);
    expect(Object.fromEntries(moved.skills.map((s) => [s.id, s.status]))).toMatchObject({ [SKILL]: "editing", "unit-rate": "approved" });
    const [change] = (await author.skill(SKILL)).data.changes!.items[0].fields;
    expect(change.before).toContain("Their wording.");
    expect(change.after).toContain("Take your time.");
    // Names of people in another school are not shown.
    expect((await author.history()).data[0].publishedBy).toBe("Someone at another school");
  });

  it("survives a demo reset", async () => {
    const id = await publishEdit(author, reviewer, SKILL, (c) => { c.skill.objective += " Kept."; });
    await resetDemo();
    expect(release.id).toBe(id);
    expect(getSkill(SKILL)!.objective).toContain("Kept.");
    const today = await student(await signIn("stu-ana")).today();
    expect((await getRepository().transaction((db) => db.sessions.get(today.sessionId!)))!.releaseId).toBe(id);
  });
});

describe("files", () => {
  const exported = async (scope: string) => call<DraftFile>(exportRoute.GET, { cookie: author.cookie, query: `?scope=${scope}` });
  const revision = async () => (await author.draft()).data.draft!.revision;

  it("exports a draft that can be changed and brought back", async () => {
    await author.start();
    expect((await exported("changed")).status).toBe(409);
    const { data: file, response } = await exported("all");
    expect(response.headers.get("content-disposition")).toContain("curriculum-draft-all.json");
    expect(file.skills).toHaveLength(release.skills.length);
    expect((await author.import(await revision(), JSON.stringify(file))).data).toMatchObject({ imported: [], unchanged: file.skills.length });

    const skill = file.skills.find((s) => s.id === SKILL)!;
    skill.items[0] = reword(skill.items[0]);
    const at = await revision();
    expect((await author.import(at, JSON.stringify(file))).data).toMatchObject({ imported: [SKILL], problems: [] });
    expect((await author.import(at, JSON.stringify(file))).status).toBe(409);
    // The same file a second time changes nothing.
    expect((await author.import(await revision(), JSON.stringify(file))).data).toMatchObject({ imported: [] });
    expect((await exported("changed")).data.skills.map((s) => s.id)).toEqual([SKILL]);
    expect(await actions()).toEqual(expect.arrayContaining(["curriculum.draft_exported", "curriculum.draft_imported"]));
  });

  it("names every bad row and changes nothing", async () => {
    await author.start();
    const { data: file } = await exported("all");
    file.skills[1].items[11].prompt = "";
    file.skills[2].skill.grade = 40;
    file.skills[3].skill.objective += " This one is fine.";
    const at = await revision();
    const { data } = await author.import(at, JSON.stringify(file));
    expect(data.imported).toEqual([]);
    expect(data.problems.map((p) => p.where)).toEqual([`${file.skills[1].id}, question 12, prompt`, `${file.skills[2].id}, skill, grade`]);
    expect((await author.draft()).data.draft!.skills.every((s) => s.status === "unchanged")).toBe(true);

    for (const [text, message] of [["{", "not valid JSON"], ["[]", ""], [`{"format":"other"}`, "not a Keystone draft file"], [JSON.stringify("x".repeat(3_000_001)), "larger than 3 MB"]]) {
      const bad = (await author.import(at, text)).data;
      expect(bad.totalProblems, text.slice(0, 20)).toBeGreaterThan(0);
      expect(bad.problems.map((p) => p.message).join(" ")).toContain(message);
    }
  });
});

describe("registry", () => {
  const holder = globalThis as { keystoneCurriculum?: { checkedAt: number } };

  it("brings a server that did not publish up to date", async () => {
    await refreshCurriculum(getRepository(), true);
    const other = holder.keystoneCurriculum!;
    const before = release.id;
    // Another server publishes: it has a registry of its own.
    holder.keystoneCurriculum = undefined;
    const id = await publishEdit(author, reviewer, SKILL, (c) => { c.skill.objective += " Elsewhere."; });
    holder.keystoneCurriculum = other;
    expect(release.id).toBe(before);
    other.checkedAt -= 6_000;
    await author.draft();
    expect(release.id).toBe(id);
  });

  it("asks storage once for many requests, and keeps serving when storage fails", async () => {
    const real = getRepository();
    const serving = release.id;
    let reads = 0;
    let broken = false;
    const counted: Repository = {
      transaction: (fn, hint) => { reads++; return broken ? Promise.reject(new Error("down")) : real.transaction(fn, hint); },
      reset: () => real.reset(),
    };
    await Promise.all(Array.from({ length: 20 }, () => refreshCurriculum(counted)));
    await refreshCurriculum(counted);
    expect(reads).toBe(1);
    broken = true;
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    await refreshCurriculum(counted, true);
    expect(release.id).toBe(serving);
    // With nothing loaded yet it must not pretend.
    await expect(refreshCurriculum({ ...counted })).rejects.toThrow("down");
    quiet.mockRestore();
    await refreshCurriculum(real, true);
  });
});

/** Last, because retirements outlive a demo reset and the next release has to replace what was withdrawn. */
describe("retiring a question", () => {
  it("withdraws it from new work but not from history", async () => {
    const item = skillItems(SKILL, "practice")[2];
    const count = skillItems(SKILL, "practice").length;
    expect((await author.retire(item.id, "bad")).status).toBe(400);
    const { status, data } = await author.retire(item.id);
    expect(status, data.error).toBe(200);
    expect(data.effect).toContain("needs a replacement");
    expect(skillItems(SKILL, "practice")).toHaveLength(count - 1);
    expect(getItem(item.id)).toMatchObject({ prompt: item.prompt });
    expect((await author.retire(item.id)).status).toBe(409);
    expect((await author.retire("nothing")).status).toBe(404);
    const shown = (await call<CurriculumSkill, { id: string }>(publishedSkillRoute.GET, { cookie: author.cookie, params: { id: SKILL } })).data;
    expect(shown.items.some((i) => i.id === item.id)).toBe(false);
    expect(shown.retired).toEqual([expect.objectContaining({ id: item.id, reason: "The key is wrong" })]);
    expect((await author.history()).data[0].retirements).toHaveLength(1);
    expect(await actions()).toContain("curriculum.item_retired");

    // It cannot come back through a draft as it was.
    await author.start();
    const { data: view } = await author.skill(SKILL);
    expect(view.content.items.some((i) => i.id === item.id)).toBe(false);
    const saved = await author.edit(SKILL, (c) => { c.items.push(toItemDraft(item)); });
    expect(saved.checks.filter((c) => !c.passed).map((c) => c.check)).toEqual(["Retired items are not reused"]);
    expect((await author.submit(SKILL, saved.revision)).status).toBe(409);
    const corrected = await author.edit(SKILL, (c) => { const at = c.items.length - 1; c.items[at] = reword(c.items[at]); });
    expect(corrected.checks.every((c) => c.passed)).toBe(true);
  });

  it("stops giving a check form that lost a question", async () => {
    const check = skillItems("unit-rate", "check").filter((i) => i.form !== "C");
    const effects = [await author.retire(check.find((i) => i.form === "A")!.id), await author.retire(check.find((i) => i.form === "B")!.id)];
    for (const { data } of effects) expect(data.effect).toContain("check form");
    // Ben's lesson is on unit rates; only the complete form may follow it.
    const ben = student(await signIn("stu-ben"));
    const session = await ben.session((await ben.today()).sessionId!);
    const practised = session.phase === "instruction" ? await ben.advance(session.id) : session;
    const next = await ben.advance((await ben.practise(practised)).id);
    expect(next.items.length === 0 || next.items.every((i) => getItem(i.id)!.form === "C")).toBe(true);
  });

  it("does not leave a lesson without enough practice", async () => {
    let refusal: { status: number; data: { error?: string } } | null = null;
    for (const { id } of [...skillItems("ratio-table", "practice")]) {
      const done = await author.retire(id);
      if (done.status !== 200) { refusal = done; break; }
    }
    expect(refusal).toMatchObject({ status: 409, data: { error: expect.stringContaining("practice questions") } });
    expect(skillItems("ratio-table", "practice").length).toBeGreaterThanOrEqual(5);
  });
});
