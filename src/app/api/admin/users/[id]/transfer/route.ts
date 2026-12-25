import { transferBody } from "@/domain/contracts";
import { handle, readBody, withUser } from "@/server/http";
import { transferStudent } from "@/server/services/setup";

export const POST = handle<{ id: string }>(async ({ req, token, params }) => {
  const body = await readBody(req, transferBody);
  return withUser(token, ["school_admin"], (db, user) => transferStudent(db, user, params.id, body.classId));
});
