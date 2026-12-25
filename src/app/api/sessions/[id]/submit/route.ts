import { handle, withUser } from "@/server/http";
import { submit } from "@/server/services/learning";

export const POST = handle<{ id: string }>(({ token, params }) => withUser(token, ["student"], (db, user) => submit(db, user, params.id)));
