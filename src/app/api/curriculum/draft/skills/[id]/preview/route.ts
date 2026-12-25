import { handle, withUser } from "@/server/http";
import { previewSkill } from "@/server/services/authoring";

export const GET = handle<{ id: string }>(({ token, params }) => withUser(token, ["curriculum"], (db, user) => previewSkill(db, user, params.id)));
