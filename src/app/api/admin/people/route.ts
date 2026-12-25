import { handle, withUser } from "@/server/http";
import { people } from "@/server/services/admin";

export const GET = handle(({ token }) => withUser(token, ["school_admin"], people));
