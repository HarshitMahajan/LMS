import { rejectRequestBody } from "@/domain/contracts";
import { handle, readBody, withUser } from "@/server/http";
import { rejectDataRequest } from "@/server/services/admin";

export const POST = handle<{ id: string }>(async ({ req, token, params }) => {
  const body = await readBody(req, rejectRequestBody);
  return withUser(token, ["school_admin"], (db, user) => rejectDataRequest(db, user, params.id, body));
});
