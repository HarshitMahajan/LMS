import { handle, withUser } from "@/server/http";
import { releaseHistory } from "@/server/services/authoring";

export const GET = handle(({ token }) => withUser(token, ["curriculum"], releaseHistory));
