import { isSecure, sessionCookie } from "./auth";
import type { SignedIn } from "./services/sign-in";

/** The response every sign-in route sends: who you are, plus the session cookie. */
export const signedInResponse = (req: Request, { token, me }: SignedIn) =>
  Response.json(me, { headers: { "set-cookie": sessionCookie(token, isSecure(req), me.user.role), "cache-control": "no-store" } });

export const signedOutResponse = (req: Request) =>
  Response.json({ ok: true }, { headers: { "set-cookie": sessionCookie(null, isSecure(req)), "cache-control": "no-store" } });
