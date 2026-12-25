import { handle, withUser } from "@/server/http";
import { learnerDetail } from "@/server/services/teacher";

export const GET = handle<{ id: string; studentId: string }>(({ req, token, params }) => {
  const view = new URL(req.url).searchParams.get("view") === "summary" ? "summary" : "full";
  return withUser(token, ["teacher", "school_admin"], (db, user) => learnerDetail(db, user, params.id, params.studentId, view));
});
