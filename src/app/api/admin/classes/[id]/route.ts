import { classBody } from "@/domain/contracts";
import { handle, readBody, withUser } from "@/server/http";
import { updateClass } from "@/server/services/setup";

export const POST = handle<{ id: string }>(async ({ req, token, params }) => {
  const body = await readBody(req, classBody);
  return withUser(token, ["school_admin"], (db, user) => updateClass(db, user, params.id, body));
});
