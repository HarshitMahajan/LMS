import { startDraftBody } from "@/domain/authoring";
import { handle, readBody, withUser } from "@/server/http";
import { draftOverview, startDraft } from "@/server/services/authoring";

export const GET = handle(({ token }) => withUser(token, ["curriculum"], draftOverview));
export const POST = handle(async ({ req, token }) => {
  const body = await readBody(req, startDraftBody);
  return withUser(token, ["curriculum"], (db, user) => startDraft(db, user, body));
});
