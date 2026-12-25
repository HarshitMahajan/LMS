import { handle, withUser } from "@/server/http";
import { progress } from "@/server/services/learning";

export const GET = handle(({ token }) => withUser(token, ["student"], progress));
