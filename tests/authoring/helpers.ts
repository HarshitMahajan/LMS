import { expect } from "vitest";
import * as discardRoute from "@/app/api/curriculum/draft/discard/route";
import * as importRoute from "@/app/api/curriculum/draft/import/route";
import * as publishRoute from "@/app/api/curriculum/draft/publish/route";
import * as draftRoute from "@/app/api/curriculum/draft/route";
import * as previewRoute from "@/app/api/curriculum/draft/skills/[id]/preview/route";
import * as reviewRoute from "@/app/api/curriculum/draft/skills/[id]/review/route";
import * as skillRoute from "@/app/api/curriculum/draft/skills/[id]/route";
import * as submitRoute from "@/app/api/curriculum/draft/skills/[id]/submit/route";
import * as undoRoute from "@/app/api/curriculum/draft/skills/[id]/undo/route";
import * as updateBaseRoute from "@/app/api/curriculum/draft/update-base/route";
import * as retireRoute from "@/app/api/curriculum/items/[id]/retire/route";
import * as historyRoute from "@/app/api/curriculum/releases/route";
import type { DraftOverview, DraftSkillView, ImportResult, ItemDraft, ReleaseSummary, SkillContent, StudentPreview } from "@/domain/authoring";
import { call } from "../server/helpers";

type Failure = { error?: string };
type Id = { id: string };

/** What one curriculum person does, through the real routes. */
export function curriculumUser(cookie: string) {
  const at = (id: string) => ({ cookie, params: { id } });
  const api = {
    cookie,
    draft: () => call<DraftOverview & Failure>(draftRoute.GET, { cookie }),
    start: (title = "Spring edits") => call<DraftOverview & Failure>(draftRoute.POST, { cookie, body: { title, note: "" } }),
    discard: (revision: number) => call<DraftOverview & Failure>(discardRoute.POST, { cookie, body: { revision } }),
    updateBase: (revision: number) => call<DraftOverview & Failure>(updateBaseRoute.POST, { cookie, body: { revision } }),
    import: (revision: number, file: string) => call<ImportResult & Failure>(importRoute.POST, { cookie, body: { revision, file } }),
    publish: (revision: number) => call<{ releaseId: string } & Failure>(publishRoute.POST, { cookie, body: { revision } }),
    skill: (id: string) => call<DraftSkillView & Failure, Id>(skillRoute.GET, at(id)),
    save: (id: string, revision: number, content: SkillContent) => call<DraftSkillView & Failure, Id>(skillRoute.POST, { ...at(id), body: { revision, content } }),
    preview: (id: string) => call<StudentPreview & Failure, Id>(previewRoute.GET, at(id)),
    submit: (id: string, revision: number) => call<DraftSkillView & Failure, Id>(submitRoute.POST, { ...at(id), body: { revision } }),
    undo: (id: string, revision: number) => call<DraftSkillView & Failure, Id>(undoRoute.POST, { ...at(id), body: { revision } }),
    review: (id: string, revision: number, decision: "approve" | "return", comment = "") =>
      call<DraftSkillView & Failure, Id>(reviewRoute.POST, { ...at(id), body: { revision, decision, comment } }),
    retire: (id: string, reason = "The key is wrong") => call<{ effect: string } & Failure, Id>(retireRoute.POST, { ...at(id), body: { reason } }),
    history: () => call<ReleaseSummary[] & Failure>(historyRoute.GET, { cookie }),
    /** Applies `change` to a copy of the latest version and saves it. */
    async edit(id: string, change: (content: SkillContent) => void) {
      const { data } = await api.skill(id);
      const content = structuredClone(data.content);
      change(content);
      const saved = await api.save(id, data.revision, content);
      expect(saved.status, saved.data.error).toBe(200);
      return saved.data;
    },
    async submitted(id: string) {
      const sent = await api.submit(id, (await api.skill(id)).data.revision);
      expect(sent.status, sent.data.error).toBe(200);
      return sent.data;
    },
    async approved(id: string) {
      const done = await api.review(id, (await api.skill(id)).data.revision, "approve");
      expect(done.status, done.data.error).toBe(200);
      return done.data;
    },
    async published() {
      const { data } = await api.draft();
      const done = await api.publish(data.draft!.revision);
      expect(done.status, done.data.error).toBe(200);
      return done.data.releaseId;
    },
  };
  return api;
}
export type CurriculumUser = ReturnType<typeof curriculumUser>;

/** Draft, edit, submit, approve and publish one change. */
export async function publishEdit(author: CurriculumUser, reviewer: CurriculumUser, skillId: string, change: (content: SkillContent) => void) {
  expect((await author.start()).status).toBe(200);
  await author.edit(skillId, change);
  await author.submitted(skillId);
  await reviewer.approved(skillId);
  return author.published();
}

/** The same question with a visibly different wording. */
export const reword = (item: ItemDraft): ItemDraft => ({ ...item, prompt: `${item.prompt} Take your time.` });
