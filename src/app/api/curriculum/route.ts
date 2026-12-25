import { handle, withUser } from "@/server/http";
import { curriculum } from "@/server/services/staff";

export const GET = handle(({ token }) => withUser(token, ["curriculum"], async (_db, user) => curriculum(user)));
