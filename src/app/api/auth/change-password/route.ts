import { changePasswordBody } from "@/domain/contracts";
import { handle, readBody } from "@/server/http";
import { changePassword } from "@/server/services/sign-in";

export const POST = handle(async ({ req, token }) => {
  const { current, next } = await readBody(req, changePasswordBody);
  await changePassword(token, current, next);
  return { ok: true };
});
