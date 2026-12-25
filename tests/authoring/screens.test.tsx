/** Renders the authoring screens with real API responses. Catches a screen that breaks on real data; it is not a visual check. */
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as compareRoute from "@/app/api/curriculum/releases/compare/route";
import * as catalogRoute from "@/app/api/curriculum/route";
import * as publishedSkillRoute from "@/app/api/curriculum/skills/[id]/route";
import type { CurriculumSkill } from "@/domain/contracts";
import { DraftScreen } from "@/features/curriculum/draft";
import { History } from "@/features/curriculum/history";
import { ItemList } from "@/features/curriculum/item-list";
import { ChangeView } from "@/features/curriculum/parts";
import { Preview } from "@/features/curriculum/preview";
import { Release } from "@/features/curriculum/release";
import { SkillDetail } from "@/features/curriculum/skill";
import { SkillEditor } from "@/features/curriculum/skill-editor";
import { ApiError } from "@/lib/api";
import { release, skillItems } from "@/server/curriculum/release";
import { call, resetDemo, signIn } from "../server/helpers";
import { curriculumUser, publishEdit, reword, type CurriculumUser } from "./helpers";

const store = vi.hoisted(() => ({ data: {} as Record<string, unknown>, error: undefined as unknown }));
vi.mock("@/lib/use-query", () => ({
  useQuery: (key: string) => {
    const hit = Object.keys(store.data).filter((prefix) => key.startsWith(prefix)).sort((a, b) => b.length - a.length)[0];
    return { data: hit && store.data[hit], error: store.error, loading: !hit && !store.error, stale: false, refetch: async () => {}, setData: () => {} };
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), usePathname: () => "/" }));

const show = (element: ReactElement, data: Record<string, unknown>, error?: ApiError) => {
  store.data = data;
  store.error = error;
  return renderToStaticMarkup(element);
};
const SKILL = "ratio-scale";
let author: CurriculumUser;
let reviewer: CurriculumUser;

beforeEach(async () => {
  await resetDemo();
  author = curriculumUser(await signIn("usr-curriculum"));
  reviewer = curriculumUser(await signIn("usr-curriculum-2"));
});

describe("curriculum screens", () => {
  it("shows loading, refused and missing states", () => {
    for (const screen of [<DraftScreen key="d" />, <History key="h" />, <SkillEditor key="s" skillId={SKILL} />]) {
      expect(show(screen, {})).toContain("Loading");
      expect(show(screen, {}, new ApiError(403, "Not yours"))).toContain("Not yours");
      expect(show(screen, {}, new ApiError(500, "Broken"))).toContain("Try again");
    }
    expect(show(<SkillEditor skillId={SKILL} />, {}, new ApiError(404, "There is no open draft."))).toContain("Go to the draft");
  });

  it("shows the draft from start to ready", async () => {
    const before = show(<DraftScreen />, { "curriculum-draft": { ...(await author.draft()).data, otherReviewers: 0 } });
    expect(before).toContain("Start a draft");
    expect(before).toContain("You need a second curriculum person");

    await author.start("Spring edits");
    await author.edit(SKILL, (c) => { c.items[0] = reword(c.items[0]); });
    const open = show(<DraftScreen />, { "curriculum-draft": (await author.draft()).data });
    for (const text of ["Spring edits", "Before you can publish", "1 skill not yet submitted for review.", "Release checks", "Export changed skills", ...release.skills.map((s) => s.standard)]) expect(open).toContain(text);

    const refused = { ...(await author.draft()).data, publishing: { allowed: false, message: "Only named people can publish.", accountId: "usr-x" } };
    expect(show(<DraftScreen />, { "curriculum-draft": refused })).toContain("Copy my account id");

    await author.submitted(SKILL);
    await reviewer.approved(SKILL);
    expect(show(<DraftScreen />, { "curriculum-draft": (await author.draft()).data })).toContain("Ready to publish");
  });

  it("shows the editor, every question form, the changes and both previews", async () => {
    await author.start();
    const view = await author.edit(SKILL, (c) => { c.items[0] = reword(c.items[0]); });
    const page = show(<SkillEditor skillId={SKILL} />, { "draft-skill-": view, "draft-preview-": (await author.preview(SKILL)).data });
    for (const text of ["Skill and lesson", "Questions", "Changes and review", "Preview", "Small-group activity", "Prerequisites"]) expect(page).toContain(text);
    expect(page).not.toContain("Unsaved changes");

    for (const type of ["multiple_choice", "whole_number", "fraction"]) {
      const owner = release.items.find((i) => i.responseType === type && i.misconceptions)!;
      const { content, mistakes } = (await author.skill(owner.skillId)).data;
      const at = content.items.findIndex((i) => i.id === owner.id);
      const form = show(<ItemList content={content} mistakes={mistakes} errorAt={(p) => (p.endsWith("prompt") ? "Write the question" : undefined)} broken={new Set([at])} open={at} setOpen={() => {}} onChange={() => {}} />, {});
      for (const text of ["Needs a fix", "Write the question", "Correct answer", type === "multiple_choice" ? "Add choice" : "Add wrong answer", "Question family"]) expect(form, type).toContain(text);
    }

    const changes = show(<ChangeView change={view.changes!} />, {});
    expect(changes).toContain("Take your time.");
    expect(changes).toContain("Before");

    const hint = view.content.items.find((i) => i.pool === "practice" && i.hints.length)!.hints[0];
    const student = show(<Preview skillId={SKILL} revision={1} content={view.content} mistakes={view.mistakes} dirty={false} />, { "draft-preview-": (await author.preview(SKILL)).data });
    expect(student).toContain("Take your time.");
    expect(student).not.toContain("Correct answer");
    expect(student).not.toContain(hint);
  });

  it("shows the history, a comparison, and the published skill with a retired question", async () => {
    expect(show(<History />, { releases: (await author.history()).data })).toContain("Current");
    const before = release.id;
    const id = await publishEdit(author, reviewer, SKILL, (c) => { c.items[0] = reword(c.items[0]); });
    const difference = (await call(compareRoute.GET, { cookie: author.cookie, query: `?from=${before}&to=${id}` })).data;
    const page = show(<History />, { releases: (await author.history()).data, "compare-": difference });
    for (const text of ["Compare releases", "Marcus Bell", "1 skill differs", "Take your time.", "Show changes"]) expect(page).toContain(text);

    expect((await author.retire(skillItems(SKILL, "practice")[1].id)).status).toBe(200);
    const catalog = (await call(catalogRoute.GET, { cookie: author.cookie })).data;
    const skill = (await call<CurriculumSkill, { id: string }>(publishedSkillRoute.GET, { cookie: author.cookie, params: { id: SKILL } })).data;
    const detail = show(<SkillDetail skillId={SKILL} />, { curriculum: catalog, "curriculum-skill-": skill });
    for (const text of ["Retired questions", "The key is wrong", ">Retire<", "Edit in the draft"]) expect(detail).toContain(text);
    expect(show(<Release />, { curriculum: catalog })).toContain("Failed checks");
  });
});
