import { handle, withUser } from "@/server/http";
import { classDetail, requireClass } from "@/server/services/teacher";

export const GET = handle<{ id: string }>(({ token, params }) =>
  withUser(token, ["teacher", "school_admin"], async (db, user) => classDetail(db, await requireClass(db, user, params.id))));
