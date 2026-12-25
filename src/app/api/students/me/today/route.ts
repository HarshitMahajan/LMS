import { handle, withUser } from "@/server/http";
import { today } from "@/server/services/learning";

export const GET = handle(({ token }) => withUser(token, ["student"], today));
