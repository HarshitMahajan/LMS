import { flagActionBody } from "@/domain/contracts";
import { handle, readBody, withUser } from "@/server/http";
import { actOnFlag } from "@/server/services/teacher";

export const POST = handle<{ id: string }>(async ({ req, token, params }) => {
  const { note } = await readBody(req, flagActionBody);
  return withUser(token, ["teacher"], (db, user) => actOnFlag(db, user, params.id, "acknowledge", note));
});
