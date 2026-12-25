import { handle, withUser } from "@/server/http";
import { grantSafety } from "@/server/services/safety-team";
import { deliverLink } from "@/server/services/setup";

/** Gives a colleague the safety role, or lets a deactivated member back in. Either way they choose a new password. */
export const POST = handle<{ id: string }>(async ({ token, params }) =>
  deliverLink(await withUser(token, ["safety"], (db, user) => grantSafety(db, user, params.id))));
