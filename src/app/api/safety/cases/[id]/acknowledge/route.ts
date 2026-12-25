import { safetyAckBody } from "@/domain/contracts";
import { handle, readBody, withUser } from "@/server/http";
import { acknowledgeSafetyCase } from "@/server/services/staff";

export const POST = handle<{ id: string }>(async ({ req, token, params }) => {
  const { disposition } = await readBody(req, safetyAckBody);
  return withUser(token, ["safety"], (db, user) => acknowledgeSafetyCase(db, user, params.id, disposition));
});
