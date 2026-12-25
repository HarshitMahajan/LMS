import { handle } from "@/server/http";
import { signOutEverywhere } from "@/server/services/sign-in";
import { signedOutResponse } from "@/server/signed-in";

export const POST = handle(async ({ req, token }) => {
  await signOutEverywhere(token);
  return signedOutResponse(req);
});
