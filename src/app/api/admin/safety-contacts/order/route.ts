import { safetyContactOrderBody } from "@/domain/contracts";
import { handle, readBody, withUser } from "@/server/http";
import { orderSafetyContacts } from "@/server/services/setup";

export const POST = handle(async ({ req, token }) => {
  const body = await readBody(req, safetyContactOrderBody);
  return withUser(token, ["school_admin"], (db, user) => orderSafetyContacts(db, user, body.ids));
});
