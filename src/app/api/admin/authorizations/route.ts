import { authorizationBody } from "@/domain/contracts";
import { handle, readBody, withUser } from "@/server/http";
import { addAuthorization } from "@/server/services/setup";

export const POST = handle(async ({ req, token }) => {
  const body = await readBody(req, authorizationBody);
  return withUser(token, ["school_admin"], (db, user) => addAuthorization(db, user, body));
});
