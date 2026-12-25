import { handle } from "@/server/http";
import { signOut } from "@/server/services/sign-in";
import { signedOutResponse } from "@/server/signed-in";

export const POST = handle(async ({ req, token }) => {
  if (token) await signOut(token);
  return signedOutResponse(req);
});
