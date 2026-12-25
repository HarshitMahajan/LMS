import { safetyColleagueBody } from "@/domain/contracts";
import { HttpError } from "@/server/errors";
import { handle, readBody, withUser } from "@/server/http";
import { EMAIL_TAKEN } from "@/server/services/accounts";
import { addColleague, safetyTeam } from "@/server/services/safety-team";
import { deliverLink } from "@/server/services/setup";

export const GET = handle(({ token }) => withUser(token, ["safety"], safetyTeam));

export const POST = handle(async ({ req, token }) => {
  const body = await readBody(req, safetyColleagueBody);
  try {
    return await deliverLink(await withUser(token, ["safety"], (db, user) => addColleague(db, user, body)));
  } catch (error) {
    // On Postgres an account in another school is invisible to us, so only the unique index can report it.
    if ((error as { code?: unknown } | null)?.code === "23505") throw new HttpError(409, EMAIL_TAKEN);
    throw error;
  }
});
