/** Google sign-in: OpenID Connect authorization code flow with PKCE, state and nonce. Off until its two keys are set. */
import { createHash } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { newToken } from "./auth";

const GOOGLE = {
  issuers: ["https://accounts.google.com", "accounts.google.com"],
  authorize: "https://accounts.google.com/o/oauth2/v2/auth",
  token: "https://oauth2.googleapis.com/token",
  jwks: "https://www.googleapis.com/oauth2/v3/certs",
};

/** GOOGLE_TEST_ISSUER points tests at a local stand-in. Production always uses Google. */
function provider(): typeof GOOGLE {
  const test = process.env.NODE_ENV === "production" ? undefined : process.env.GOOGLE_TEST_ISSUER;
  return test ? { issuers: [test], authorize: `${test}/authorize`, token: `${test}/token`, jwks: `${test}/jwks` } : GOOGLE;
}

export const googleEnabled = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

/** Kept in a short-lived cookie between leaving for Google and coming back. */
export interface Handshake { state: string; nonce: string; verifier: string; next: string | null }

export const newHandshake = (next: string | null): Handshake => ({ state: newToken(), nonce: newToken(), verifier: newToken(), next });
export const packHandshake = (value: Handshake) => Buffer.from(JSON.stringify(value)).toString("base64url");
export function unpackHandshake(value: string | null): Handshake | null {
  try {
    const parsed = JSON.parse(Buffer.from(value ?? "", "base64url").toString()) as Partial<Handshake>;
    return parsed.state && parsed.nonce && parsed.verifier ? (parsed as Handshake) : null;
  } catch {
    return null;
  }
}

export function authorizeUrl(handshake: Handshake, redirectUri: string): string {
  const url = new URL(provider().authorize);
  url.search = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!, redirect_uri: redirectUri, response_type: "code", scope: "openid email",
    state: handshake.state, nonce: handshake.nonce, code_challenge: createHash("sha256").update(handshake.verifier).digest("base64url"),
    code_challenge_method: "S256",
    // Chromebooks are shared, so always ask which account to use.
    prompt: "select_account",
  }).toString();
  return url.toString();
}

let keys: { url: string; set: ReturnType<typeof createRemoteJWKSet> } | undefined;
function keySet(url: string) {
  if (keys?.url !== url) keys = { url, set: createRemoteJWKSet(new URL(url)) };
  return keys.set;
}

/** Trades the code for a verified email address. Throws if any check fails. */
export async function verifiedEmail(code: string, handshake: Handshake, redirectUri: string): Promise<string> {
  const { issuers, token, jwks } = provider();
  const response = await fetch(token, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code", code, redirect_uri: redirectUri, code_verifier: handshake.verifier,
      client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Google token exchange failed with ${response.status}`);
  const { id_token: idToken } = (await response.json()) as { id_token?: string };
  if (!idToken) throw new Error("Google sent no id_token");
  const { payload } = await jwtVerify(idToken, keySet(jwks), {
    issuer: issuers, audience: process.env.GOOGLE_CLIENT_ID!, algorithms: ["RS256"], requiredClaims: ["exp", "iat", "nonce", "email"], clockTolerance: 30,
  });
  if (payload.nonce !== handshake.nonce) throw new Error("Google id_token has the wrong nonce");
  if (payload.email_verified !== true || typeof payload.email !== "string") throw new Error("Google has not verified this email");
  // Google only vouches for current ownership of gmail.com addresses and of addresses in a Workspace domain ("hd").
  if (!payload.hd && !payload.email.toLowerCase().endsWith("@gmail.com")) throw new Error("Google is not the authority for this email domain");
  return payload.email;
}
