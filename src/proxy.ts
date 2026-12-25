/**
 * Sends signed-out visitors from app pages to sign-in, and back afterwards. This only checks that a session cookie is
 * present; the API checks the session itself on every request, so nothing is protected by this file alone.
 */
import { NextResponse, type NextRequest } from "next/server";
import { isSecure, tokenFrom } from "@/server/auth";

export function proxy(request: NextRequest) {
  if (tokenFrom(request.headers.get("cookie"), isSecure(request))) return NextResponse.next();
  const url = request.nextUrl.clone();
  const next = `${url.pathname}${url.search}`;
  url.pathname = "/sign-in";
  url.search = "";
  url.searchParams.set("next", next);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/learn/:path*", "/teacher/:path*", "/admin/:path*", "/curriculum/:path*", "/safety/:path*", "/account/:path*"],
};
