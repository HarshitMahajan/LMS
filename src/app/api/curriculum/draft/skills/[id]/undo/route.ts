import { draftRevisionBody } from "@/domain/authoring";
import { handle, readBody, withUser } from "@/server/http";
import { undoSkill } from "@/server/services/authoring";

export const POST = handle<{ id: string }>(async ({ req, token, params }) => {
  const { revision } = await readBody(req, draftRevisionBody);
  return withUser(token, ["curriculum"], (db, user) => undoSkill(db, user, params.id, revision));
});
