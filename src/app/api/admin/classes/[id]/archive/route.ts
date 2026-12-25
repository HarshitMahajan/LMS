import { handle, withUser } from "@/server/http";
import { archiveClass } from "@/server/services/setup";

export const POST = handle<{ id: string }>(({ token, params }) => withUser(token, ["school_admin"], (db, user) => archiveClass(db, user, params.id)));
