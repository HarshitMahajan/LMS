import { reviewBody } from "@/domain/authoring";
import { handle, readBody, withUser } from "@/server/http";
import { reviewSkill } from "@/server/services/authoring";

export const POST = handle<{ id: string }>(async ({ req, token, params }) => {
  const body = await readBody(req, reviewBody);
  return withUser(token, ["curriculum"], (db, user) => reviewSkill(db, user, params.id, body));
});
