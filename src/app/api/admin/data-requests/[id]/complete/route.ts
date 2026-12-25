import { handle, withUser } from "@/server/http";
import { completeDataRequest } from "@/server/services/admin";

export const POST = handle<{ id: string }>(({ token, params }) => withUser(token, ["school_admin"], (db, user) => completeDataRequest(db, user, params.id)));
