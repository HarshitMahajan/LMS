import { handle, withUser } from "@/server/http";
import { deliverLink, staffLink } from "@/server/services/setup";

export const POST = handle<{ id: string }>(async ({ token, params }) =>
  deliverLink(await withUser(token, ["school_admin"], (db, user) => staffLink(db, user, params.id, "invite"))));
