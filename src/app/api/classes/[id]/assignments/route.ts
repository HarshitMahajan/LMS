import { assignBody } from "@/domain/contracts";
import { handle, readBody, withUser } from "@/server/http";
import { assign, openAssignments, requireClass } from "@/server/services/teacher";

export const GET = handle<{ id: string }>(({ token, params }) =>
  withUser(token, ["teacher"], async (db, user) => openAssignments(db, await requireClass(db, user, params.id))));

export const POST = handle<{ id: string }>(async ({ req, token, params }) => {
  const body = await readBody(req, assignBody);
  return withUser(token, ["teacher"], (db, user) => assign(db, user, params.id, body));
});
