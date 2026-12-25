import { handle, withUser } from "@/server/http";
import { auditPage } from "@/server/services/admin";
import { auditFilter } from "../filter";

export const GET = handle(({ req, token }) => withUser(token, ["school_admin"], async (db, user) => {
  const { page, ...filter } = auditFilter(req);
  return auditPage(db, user, filter, page);
}));
