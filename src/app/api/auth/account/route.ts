import { handle } from "@/server/http";
import { account } from "@/server/services/sign-in";

export const GET = handle(({ token }) => account(token));
