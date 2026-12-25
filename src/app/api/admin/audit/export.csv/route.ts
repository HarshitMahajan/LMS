import { handle, withUser } from "@/server/http";
import { auditCsv } from "@/server/services/admin";
import { auditFilter } from "../filter";

export const GET = handle(async ({ req, token }) => {
  const csv = await withUser(token, ["school_admin"], async (db, user) => auditCsv(db, user, auditFilter(req)));
  return new Response(csv, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="audit-log.csv"', "cache-control": "no-store" },
  });
});
