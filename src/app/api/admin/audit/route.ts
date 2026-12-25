import { handle, withUser } from "@/server/http";
import { auditLog } from "@/server/services/admin";

export const GET = handle(({ token }) => withUser(token, ["school_admin"], auditLog));
