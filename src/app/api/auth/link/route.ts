import { linkBody } from "@/domain/contracts";
import { handle, readBody } from "@/server/http";
import { previewLink } from "@/server/services/sign-in";

/** Shows who an invite or reset link is for. A POST, so the token stays out of URLs and logs. */
export const POST = handle(async ({ req }) => {
  const { token, purpose } = await readBody(req, linkBody);
  return previewLink(token, purpose);
});
