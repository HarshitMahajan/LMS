import { handle, withUser } from "@/server/http";
import { buildReport } from "@/server/services/report";
import { requireClass } from "@/server/services/teacher";

export const GET = handle<{ id: string }>(({ req, token, params }) => {
  const range = Object.fromEntries(new URL(req.url).searchParams);
  return withUser(token, ["teacher", "school_admin"], async (db, user) => buildReport(db, await requireClass(db, user, params.id), range));
});
