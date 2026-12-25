import { destination } from "@/features/auth/paths";
import { buildCookie, cookieName, isSecure, publicOrigin, readCookie, sessionCookie } from "@/server/auth";
import { HttpError } from "@/server/errors";
import { googleEnabled, unpackHandshake, verifiedEmail } from "@/server/google";
import { handle } from "@/server/http";
import { signInGoogle } from "@/server/services/sign-in";

export const GET = handle(async ({ req, token }) => {
  if (!googleEnabled()) throw new HttpError(404, "Google sign-in is not set up here.");
  const secure = isSecure(req);
  const redirect = (location: string, cookies: string[] = []) => {
    const headers = new Headers({ location, "cache-control": "no-store" });
    for (const cookie of [buildCookie("keystone_google", "", secure, 0), ...cookies]) headers.append("set-cookie", cookie);
    return new Response(null, { status: 303, headers });
  };

  const query = new URL(req.url).searchParams;
  const handshake = unpackHandshake(readCookie(req.headers.get("cookie"), cookieName("keystone_google", secure)));
  const code = query.get("code");
  if (query.get("error") === "access_denied") return redirect("/sign-in?error=google_cancelled");
  if (!handshake || !code || query.get("state") !== handshake.state) return redirect("/sign-in?error=google");

  let email: string;
  try {
    email = await verifiedEmail(code, handshake, `${publicOrigin(req)}/api/auth/google/callback`);
  } catch (error) {
    console.error("Google sign-in refused:", error instanceof Error ? error.message : "unknown error");
    return redirect("/sign-in?error=google");
  }
  const signedIn = await signInGoogle(email, token);
  if (!signedIn) return redirect("/sign-in?error=google_no_account");
  const { role } = signedIn.me.user;
  return redirect(destination(role, handshake.next), [sessionCookie(signedIn.token, secure, role)]);
});
