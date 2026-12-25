import { after } from "next/server";
import { forgotPasswordBody } from "@/domain/contracts";
import { handle, readBody } from "@/server/http";
import { canEmailResets, emailReset } from "@/server/services/sign-in";

export const POST = handle(async ({ req }) => {
  const { email } = await readBody(req, forgotPasswordBody);
  if (!canEmailResets()) return { emailed: false };
  // Runs after the response, so neither the answer nor its timing shows whether the account exists.
  after(() => emailReset(email).catch((error) => console.error("Password reset email failed:", error instanceof Error ? error.message : "unknown error")));
  return { emailed: true };
});
