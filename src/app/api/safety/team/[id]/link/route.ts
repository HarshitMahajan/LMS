import { handle, withUser } from "@/server/http";
import { colleagueLink } from "@/server/services/safety-team";
import { deliverLink } from "@/server/services/setup";

export const POST = handle<{ id: string }>(async ({ token, params }) =>
  deliverLink(await withUser(token, ["safety"], (db, user) => colleagueLink(db, user, params.id))));
