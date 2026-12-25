import { safeNext } from "@/features/auth/paths";
import { buildCookie, isSecure, publicOrigin } from "@/server/auth";
import { HttpError } from "@/server/errors";
import { authorizeUrl, googleEnabled, newHandshake, packHandshake } from "@/server/google";
import { handle } from "@/server/http";

/** Leaves for Google. The callback only accepts an answer that matches the cookie set here. */
export const GET = handle(async ({ req }) => {
  if (!googleEnabled()) throw new HttpError(404, "Google sign-in is not set up here.");
  const handshake = newHandshake(safeNext(new URL(req.url).searchParams.get("next")));
  const location = authorizeUrl(handshake, `${publicOrigin(req)}/api/auth/google/callback`);
  const cookie = buildCookie("keystone_google", packHandshake(handshake), isSecure(req), 600);
  return new Response(null, { status: 303, headers: { location, "set-cookie": cookie, "cache-control": "no-store" } });
});
