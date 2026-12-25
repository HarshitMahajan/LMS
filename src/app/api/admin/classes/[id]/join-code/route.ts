import { handle, withUser } from "@/server/http";
import { regenerateJoinCode } from "@/server/services/setup";

export const POST = handle<{ id: string }>(({ token, params }) => withUser(token, ["school_admin"], (db, user) => regenerateJoinCode(db, user, params.id)));
