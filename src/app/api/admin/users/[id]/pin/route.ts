import { handle, withUser } from "@/server/http";
import { studentPin } from "@/server/services/setup";

export const POST = handle<{ id: string }>(({ token, params }) => withUser(token, ["school_admin"], (db, user) => studentPin(db, user, params.id)));
