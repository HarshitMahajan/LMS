import { draftRevisionBody } from "@/domain/authoring";
import { handle, readBody, withUser } from "@/server/http";
import { submitSkill } from "@/server/services/authoring";

export const POST = handle<{ id: string }>(async ({ req, token, params }) => {
  const { revision } = await readBody(req, draftRevisionBody);
  return withUser(token, ["curriculum"], (db, user) => submitSkill(db, user, params.id, revision));
});
