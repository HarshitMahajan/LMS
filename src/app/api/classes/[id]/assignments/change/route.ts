import { assignmentChangeBody } from "@/domain/contracts";
import { handle, readBody, withUser } from "@/server/http";
import { changeAssignments } from "@/server/services/teacher";

export const POST = handle<{ id: string }>(async ({ req, token, params }) => {
  const body = await readBody(req, assignmentChangeBody);
  return withUser(token, ["teacher"], (db, user) => changeAssignments(db, user, params.id, body));
});
