import { handle, withUser } from "@/server/http";
import { curriculumSkill } from "@/server/services/staff";

export const GET = handle<{ id: string }>(({ token, params }) => withUser(token, ["curriculum"], (db) => curriculumSkill(db, params.id)));
