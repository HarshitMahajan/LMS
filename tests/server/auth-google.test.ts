/** Google sign-in against a local stand-in issuer. The real Google is never contacted. */
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { SignJWT, exportJWK, generateKeyPair, type JWTPayload } from "jose";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import * as callbackRoute from "@/app/api/auth/google/callback/route";
import * as startRoute from "@/app/api/auth/google/route";
import * as meRoute from "@/app/api/me/route";
import type { Me } from "@/domain/contracts";
import { getRepository } from "@/server/store";
import { call, resetDemo } from "./helpers";

const CLIENT = "client-123";
let server: Server;
let issuer: string;
let keys: Awaited<ReturnType<typeof generateKeyPair>>;
let otherKeys: typeof keys;
let email: string;
/** What the stand-in does next: claims to change, and which key signs. */
let twist: { claims?: JWTPayload; expires?: string; wrongKey?: boolean; status?: number } = {};
let challenge = "";
let nonce = "";
let exchanges = 0;

beforeAll(async () => {
  keys = await generateKeyPair("RS256");
  otherKeys = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(keys.publicKey)), kid: "k1", alg: "RS256", use: "sig" };
  server = createServer(async (req, res) => {
    const send = (status: number, body: unknown) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    if (req.url === "/jwks") return send(200, { keys: [jwk] });
    let text = "";
    for await (const chunk of req) text += chunk;
    const form = new URLSearchParams(text);
    exchanges++;
    const proof = createHash("sha256").update(form.get("code_verifier") ?? "").digest("base64url");
    if (twist.status || proof !== challenge || form.get("client_secret") !== "shh" || form.get("code") !== "good-code") return send(twist.status ?? 400, { error: "invalid_grant" });
    const token = await new SignJWT({ email, email_verified: true, hd: "school.example", nonce, ...twist.claims })
      .setProtectedHeader({ alg: "RS256", kid: "k1" }).setIssuer(twist.claims?.iss ?? issuer).setAudience(twist.claims?.aud ?? CLIENT)
      .setIssuedAt(Math.floor(Date.now() / 1000) - 3600 * (twist.expires ? 2 : 0)).setExpirationTime(twist.expires ?? "1h")
      .sign((twist.wrongKey ? otherKeys : keys).privateKey);
    send(200, { id_token: token });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => void server.close());

beforeEach(async () => {
  await resetDemo();
  twist = {};
  exchanges = 0;
  vi.stubEnv("GOOGLE_CLIENT_ID", CLIENT);
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "shh");
  vi.stubEnv("GOOGLE_TEST_ISSUER", issuer);
  vi.stubEnv("APP_URL", "");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  email = (await getRepository().transaction((db) => db.users.get("usr-teacher")))!.email!;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function start(query = "") {
  const { status, response } = await call(startRoute.GET, { query });
  expect(status).toBe(303);
  const url = new URL(response.headers.get("location")!);
  challenge = url.searchParams.get("code_challenge")!;
  nonce = url.searchParams.get("nonce")!;
  return { url, state: url.searchParams.get("state")!, cookie: response.headers.get("set-cookie")!.split(";")[0] };
}
async function finish(cookie: string, state: string, code = "good-code") {
  const { response } = await call(callbackRoute.GET, { cookie, query: `?code=${code}&state=${state}` });
  const session = response.headers.getSetCookie().find((c) => c.startsWith("keystone_session="))?.split(";")[0];
  return { location: response.headers.get("location"), session };
}
const signIn = async (query = "") => {
  const { cookie, state } = await start(query);
  return finish(cookie, state);
};

it("is hidden until both keys are set", async () => {
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "");
  expect((await call(startRoute.GET)).status).toBe(404);
  expect((await call(callbackRoute.GET)).status).toBe(404);
});

it("asks for a code with PKCE, state and nonce, and signs in the matching account", async () => {
  const { url, cookie, state } = await start("?next=/teacher/classes/cls-math6");
  expect(url.origin).toBe(issuer);
  expect(Object.fromEntries(url.searchParams)).toMatchObject({
    client_id: CLIENT, response_type: "code", scope: "openid email", code_challenge_method: "S256", redirect_uri: "http://localhost/api/auth/google/callback",
  });
  const { location, session } = await finish(cookie, state);
  expect(location).toBe("/teacher/classes/cls-math6");
  expect((await call<Me>(meRoute.GET, { cookie: session })).data.user.id).toBe("usr-teacher");
});

it("signs in students too, and never returns to another site", async () => {
  await getRepository().transaction(async (db) => db.users.put({ ...(await db.users.get("stu-keira"))!, email: "keira@school.example" }));
  email = "Keira@School.example";
  expect((await signIn("?next=https://evil.example")).location).toBe("/learn");
});

it("never creates an account and refuses deactivated people", async () => {
  const count = async () => (await getRepository().transaction((db) => db.users.list())).length;
  const before = await count();
  const known = email;
  email = "stranger@school.example";
  expect(await signIn()).toEqual({ location: "/sign-in?error=google_no_account", session: undefined });
  expect(await count()).toBe(before);
  email = known;
  await getRepository().transaction(async (db) => db.users.put({ ...(await db.users.get("usr-teacher"))!, active: false }));
  expect(await signIn()).toEqual({ location: "/sign-in?error=google_no_account", session: undefined });
});

it("refuses a missing handshake, a different state and a cancelled sign-in before contacting the issuer", async () => {
  const { cookie, state } = await start();
  expect((await finish("", state)).location).toBe("/sign-in?error=google");
  expect((await finish("keystone_google=junk", state)).location).toBe("/sign-in?error=google");
  expect((await finish(cookie, "other")).location).toBe("/sign-in?error=google");
  const { response } = await call(callbackRoute.GET, { cookie, query: `?error=access_denied&state=${state}` });
  expect(response.headers.get("location")).toBe("/sign-in?error=google_cancelled");
  expect(exchanges).toBe(0);
});

it.each<[string, typeof twist]>([
  ["wrong issuer", { claims: { iss: "https://evil.example" } }],
  ["wrong audience", { claims: { aud: "someone-else" } }],
  ["wrong nonce", { claims: { nonce: "replayed" } }],
  ["expired token", { expires: "-1h" }],
  ["wrong signing key", { wrongKey: true }],
  ["unverified email", { claims: { email_verified: false } }],
  ["an email domain Google does not manage", { claims: { hd: undefined } }],
  ["a failed code exchange", { status: 500 }],
])("refuses %s", async (_name, change) => {
  twist = change;
  expect(await signIn()).toEqual({ location: "/sign-in?error=google", session: undefined });
  expect(exchanges).toBe(1);
});

it("refuses a code that was issued to another browser", async () => {
  const victim = await start();
  await start();
  expect((await finish(victim.cookie, victim.state)).location).toBe("/sign-in?error=google");
});
