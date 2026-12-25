import { handle, withUser } from "@/server/http";
import { reactivate } from "@/server/services/setup";

export const POST = handle<{ id: string }>(({ token, params }) => withUser(token, ["school_admin"], (db, user) => reactivate(db, user, params.id)));
