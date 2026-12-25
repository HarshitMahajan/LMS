import { handle, withUser } from "@/server/http";
import { listClasses } from "@/server/services/teacher";

export const GET = handle(({ token }) => withUser(token, ["teacher", "school_admin"], listClasses));
