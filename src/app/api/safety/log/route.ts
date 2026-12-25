import { handle, withUser } from "@/server/http";
import { safetyLog } from "@/server/services/safety-team";

export const GET = handle(({ token }) => withUser(token, ["safety"], safetyLog));
