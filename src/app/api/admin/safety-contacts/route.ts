import { safetyContactBody } from "@/domain/contracts";
import { handle, readBody, withUser } from "@/server/http";
import { saveSafetyContact } from "@/server/services/setup";

export const POST = handle(async ({ req, token }) => {
  const body = await readBody(req, safetyContactBody);
  return withUser(token, ["school_admin"], (db, user) => saveSafetyContact(db, user, null, body));
});
