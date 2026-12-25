import { draftDetailsBody } from "@/domain/authoring";
import { handle, readBody, withUser } from "@/server/http";
import { updateDraft } from "@/server/services/authoring";

export const POST = handle(async ({ req, token }) => {
  const body = await readBody(req, draftDetailsBody);
  return withUser(token, ["curriculum"], (db, user) => updateDraft(db, user, body));
});
