import { classBody } from "@/domain/contracts";
import { handle, readBody, withUser } from "@/server/http";
import { adminClasses, createClass } from "@/server/services/setup";

export const GET = handle(({ token }) => withUser(token, ["school_admin"], adminClasses));

export const POST = handle(async ({ req, token }) => {
  const body = await readBody(req, classBody);
  return withUser(token, ["school_admin"], (db, user) => createClass(db, user, body));
});
