import { saveSkillBody } from "@/domain/authoring";
import { handle, readBody, withUser } from "@/server/http";
import { draftSkill, saveSkill } from "@/server/services/authoring";

/** One skill holds up to 150 questions. */
const MAX_BYTES = 2_000_000;

export const GET = handle<{ id: string }>(({ token, params }) => withUser(token, ["curriculum"], (db, user) => draftSkill(db, user, params.id)));
export const POST = handle<{ id: string }>(async ({ req, token, params }) => {
  const body = await readBody(req, saveSkillBody, MAX_BYTES);
  return withUser(token, ["curriculum"], (db, user) => saveSkill(db, user, params.id, body));
});
