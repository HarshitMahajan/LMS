import { respondBody } from "@/domain/contracts";
import { handle, readBody, withUser } from "@/server/http";
import { respond } from "@/server/services/learning";

export const POST = handle<{ id: string }>(async ({ req, token, params }) => {
  const body = await readBody(req, respondBody);
  return withUser(token, ["student"], (db, user) => respond(db, user, params.id, body));
});
