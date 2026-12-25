import { staffSignInBody } from "@/domain/contracts";
import { clientAddress } from "@/server/auth";
import { handle, readBody } from "@/server/http";
import { signInStaff } from "@/server/services/sign-in";
import { signedInResponse } from "@/server/signed-in";

export const POST = handle(async ({ req, token }) =>
  signedInResponse(req, await signInStaff(await readBody(req, staffSignInBody), clientAddress(req), token)));
