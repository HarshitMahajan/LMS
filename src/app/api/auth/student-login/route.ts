import { studentSignInBody } from "@/domain/contracts";
import { clientAddress } from "@/server/auth";
import { handle, readBody } from "@/server/http";
import { signInStudent } from "@/server/services/sign-in";
import { signedInResponse } from "@/server/signed-in";

export const POST = handle(async ({ req, token }) =>
  signedInResponse(req, await signInStudent(await readBody(req, studentSignInBody), clientAddress(req), token)));
