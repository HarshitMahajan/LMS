import { handle, withUser } from "@/server/http";
import { setupChecklist } from "@/server/services/setup";

export const GET = handle(({ token }) => withUser(token, ["school_admin"], setupChecklist));
