import { staffSignInBody } from "@/domain/contracts";
import { clientAddress } from "@/server/auth";
import { isDemoAccount } from "@/server/demo";
import { HttpError } from "@/server/errors";
import { handle, readBody } from "@/server/http";
import { signInStaff, start } from "@/server/services/sign-in";
import { signedInResponse } from "@/server/signed-in";
import { getRepository } from "@/server/store";

/** The person the shared demo account opens as. The menu switches to the other roles. */
const DEMO_ADMIN = "usr-admin";

export const POST = handle(async ({ req, token }) => {
  const body = await readBody(req, staffSignInBody);
  if (!(await isDemoAccount(body.email, body.password))) return signedInResponse(req, await signInStaff(body, clientAddress(req), token));
  return signedInResponse(req, await getRepository().transaction(async (db) => {
    const admin = await db.users.get(DEMO_ADMIN);
    if (!admin?.active) throw new HttpError(409, "The demo admin was removed. Reset the demo data, then sign in again.");
    return start(db, admin, "demo", token);
  }));
});
