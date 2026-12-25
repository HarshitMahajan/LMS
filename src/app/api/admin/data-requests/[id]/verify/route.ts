import { verifyRequestBody } from "@/domain/contracts";
import { handle, readBody, withUser } from "@/server/http";
import { verifyDataRequest } from "@/server/services/admin";

export const POST = handle<{ id: string }>(async ({ req, token, params }) => {
  const body = await readBody(req, verifyRequestBody);
  return withUser(token, ["school_admin"], (db, user) => verifyDataRequest(db, user, params.id, body));
});
