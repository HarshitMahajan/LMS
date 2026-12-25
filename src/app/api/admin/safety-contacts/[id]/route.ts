import { safetyContactBody } from "@/domain/contracts";
import { handle, readBody, withUser } from "@/server/http";
import { saveSafetyContact } from "@/server/services/setup";

export const POST = handle<{ id: string }>(async ({ req, token, params }) => {
  const body = await readBody(req, safetyContactBody);
  return withUser(token, ["school_admin"], (db, user) => saveSafetyContact(db, user, params.id, body));
});
