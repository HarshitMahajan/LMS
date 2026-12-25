import { handle, withUser } from "@/server/http";
import { advance } from "@/server/services/learning";

export const POST = handle<{ id: string }>(({ token, params }) => withUser(token, ["student"], (db, user) => advance(db, user, params.id)));
