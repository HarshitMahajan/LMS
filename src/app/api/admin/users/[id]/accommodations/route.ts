import { accommodationsBody } from "@/domain/contracts";
import { handle, readBody, withUser } from "@/server/http";
import { setAccommodations } from "@/server/services/setup";

export const POST = handle<{ id: string }>(async ({ req, token, params }) => {
  const body = await readBody(req, accommodationsBody);
  return withUser(token, ["school_admin"], (db, user) => setAccommodations(db, user, params.id, body.accommodations));
});
