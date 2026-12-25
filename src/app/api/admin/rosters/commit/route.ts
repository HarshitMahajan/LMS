import { rosterCommitBody } from "@/domain/contracts";
import { handle, readBody, withUser } from "@/server/http";
import { rosterCommit } from "@/server/services/admin";

export const POST = handle(async ({ req, token }) => {
  const { importId } = await readBody(req, rosterCommitBody);
  return withUser(token, ["school_admin"], (db, user) => rosterCommit(db, user, importId));
});
