import { schoolBody } from "@/domain/contracts";
import { handle, readBody, withUser } from "@/server/http";
import { schoolSettings, updateSchool } from "@/server/services/setup";

export const GET = handle(({ token }) => withUser(token, ["school_admin"], schoolSettings));

export const POST = handle(async ({ req, token }) => {
  const body = await readBody(req, schoolBody);
  return withUser(token, ["school_admin"], (db, user) => updateSchool(db, user, body));
});
