import { roleBody } from "@/domain/contracts";
import { handle, readBody, withUser } from "@/server/http";
import { changeRole } from "@/server/services/setup";

export const POST = handle<{ id: string }>(async ({ req, token, params }) => {
  const body = await readBody(req, roleBody);
  return withUser(token, ["school_admin"], (db, user) => changeRole(db, user, params.id, body.role));
});
