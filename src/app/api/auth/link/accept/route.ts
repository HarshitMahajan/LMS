import { linkAcceptBody } from "@/domain/contracts";
import { handle, readBody } from "@/server/http";
import { acceptLink } from "@/server/services/sign-in";
import { signedInResponse } from "@/server/signed-in";

export const POST = handle(async ({ req, token: previous }) => {
  const { token, purpose, password } = await readBody(req, linkAcceptBody);
  return signedInResponse(req, await acceptLink(token, purpose, password, previous));
});
