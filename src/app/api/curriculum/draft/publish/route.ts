import { draftRevisionBody } from "@/domain/authoring";
import { refreshCurriculum } from "@/server/curriculum/registry";
import { handle, readBody, withUser } from "@/server/http";
import { publishDraft } from "@/server/services/authoring";
import { getRepository } from "@/server/store";

export const POST = handle(async ({ req, token }) => {
  const { revision } = await readBody(req, draftRevisionBody);
  const result = await withUser(token, ["curriculum"], (db, user) => publishDraft(db, user, revision));
  await refreshCurriculum(getRepository(), true);
  return result;
});
