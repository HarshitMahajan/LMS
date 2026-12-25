import { handle, withUser } from "@/server/http";
import { revokeAuthorization } from "@/server/services/setup";

export const POST = handle<{ id: string }>(({ token, params }) => withUser(token, ["school_admin"], (db, user) => revokeAuthorization(db, user, params.id)));
