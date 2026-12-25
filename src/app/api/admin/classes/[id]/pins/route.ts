import { handle, withUser } from "@/server/http";
import { signInCards } from "@/server/services/setup";

export const POST = handle<{ id: string }>(({ token, params }) => withUser(token, ["school_admin", "teacher"], (db, user) => signInCards(db, user, params.id)));
