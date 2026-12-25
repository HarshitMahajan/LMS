import { dataRequestBody } from "@/domain/contracts";
import { handle, readBody, withUser } from "@/server/http";
import { createDataRequest, dataRequests } from "@/server/services/admin";

export const GET = handle(({ token }) => withUser(token, ["school_admin"], dataRequests));

export const POST = handle(async ({ req, token }) => {
  const body = await readBody(req, dataRequestBody);
  return withUser(token, ["school_admin"], (db, user) => createDataRequest(db, user, body));
});
