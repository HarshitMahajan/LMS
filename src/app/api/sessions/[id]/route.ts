import { handle, withUser } from "@/server/http";
import { getSession } from "@/server/services/learning";

export const GET = handle<{ id: string }>(({ token, params }) => withUser(token, ["student"], (db, user) => getSession(db, user, params.id)));
