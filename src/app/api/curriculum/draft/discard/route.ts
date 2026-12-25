import { draftRevisionBody } from "@/domain/authoring";
import { handle, readBody, withUser } from "@/server/http";
import { discardDraft } from "@/server/services/authoring";

export const POST = handle(async ({ req, token }) => {
  const { revision } = await readBody(req, draftRevisionBody);
  return withUser(token, ["curriculum"], (db, user) => discardDraft(db, user, revision));
});
