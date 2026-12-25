/** Session cookies and the per-request check of who is signed in. Real and demo sign-in share the same sessions. */
import { createHash, randomBytes } from "node:crypto";
import { ROLES, type Role } from "@/domain/enums";
import { HttpError } from "./errors";
import type { Database } from "./store/repository";
import type { AuthSession, UserRecord } from "./store/types";
import { nowIso } from "./util";

const NAME = "keystone_session";
const HOUR = 3_600_000;

export const STAFF_ROLES: Role[] = ROLES.filter((role) => role !== "student");
export const sessionHours = (role: Role) => (role === "student" ? 8 : 12);

/** Shared by every bundle of this process. Off until `refreshDemo` in demo.ts has seen that the demo school is the only one. */
const demoState = globalThis as typeof globalThis & { keystoneDemoClear?: boolean };
export const setDemoClear = (clear: boolean) => { demoState.keystoneDemoClear = clear; };

/** Demo sign-in needs no password, so in production it is off unless DEMO_MODE is "true" and no real school is stored. */
export const demoEnabled = () => process.env.NODE_ENV !== "production" || (process.env.DEMO_MODE === "true" && demoState.keystoneDemoClear === true);

/** Named by the operator in CURRICULUM_PUBLISHERS: what they publish reaches every school, so no single school manages them. */
export const isNamedPublisher = (userId: string) => (process.env.CURRICULUM_PUBLISHERS ?? "").split(",").some((id) => id.trim() === userId);

/* ---------- request facts ---------- */

const first = (value: string | null) => value?.split(",")[0].trim() || null;

/** True when the browser reached us over https, including through a proxy that ends TLS. */
export function isSecure(req: Request): boolean {
  return (first(req.headers.get("x-forwarded-proto")) ?? new URL(req.url).protocol.replace(":", "")) === "https";
}

/** The origin the browser sees. APP_URL wins; otherwise it comes from the request. */
export function publicOrigin(req: Request): string {
  return process.env.APP_URL ? new URL(process.env.APP_URL).origin : requestOrigin(req);
}

function requestOrigin(req: Request): string {
  const host = first(req.headers.get("x-forwarded-host")) ?? req.headers.get("host") ?? new URL(req.url).host;
  return `${isSecure(req) ? "https" : "http"}://${host}`;
}

/**
 * Refuses state-changing requests started by another site. Browsers send at least one of these headers and page scripts
 * cannot forge them; requests with neither come from servers and tools, which carry no one's cookies.
 */
export function assertSameOrigin(req: Request) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return;
  const site = req.headers.get("sec-fetch-site");
  const origin = req.headers.get("origin");
  const allowed = site ? site === "same-origin" || site === "none" : !origin || origin === requestOrigin(req) || origin === publicOrigin(req);
  if (!allowed) throw new HttpError(403, "This request came from another site and was refused.");
}

/** Shared by everyone whose address cannot be told. Limits per address never apply to it. */
export const UNKNOWN_ADDRESS = "unknown";

/**
 * Each proxy adds the address it was called from to the end of X-Forwarded-For; anything before that can be made up by the
 * client. TRUSTED_PROXY_HOPS says how many proxies of ours stand in front, so the entry that far from the end is the client.
 * Unset or 0, or a header shorter than promised, means the address is not known.
 */
export function clientAddress(req: Request): string {
  const hops = Number(process.env.TRUSTED_PROXY_HOPS);
  if (!Number.isInteger(hops) || hops < 1) return UNKNOWN_ADDRESS;
  const address = (req.headers.get("x-forwarded-for") ?? "").split(",").at(-hops)?.trim() ?? "";
  return /^[0-9A-Fa-f:.%\[\]]{2,64}$/.test(address) ? address : UNKNOWN_ADDRESS;
}

/* ---------- cookies ---------- */

/** The __Host- prefix stops other subdomains and plain http pages from planting this cookie. Browsers only allow it on https. */
export const cookieName = (name: string, secure: boolean) => (secure ? `__Host-${name}` : name);

export function readCookie(header: string | null, name: string): string | null {
  for (const part of (header ?? "").split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return value.join("=") || null;
  }
  return null;
}

export function buildCookie(name: string, value: string, secure: boolean, maxAge: number | null) {
  const flags = `Path=/; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}${maxAge === null ? "" : `; Max-Age=${maxAge}`}`;
  return `${cookieName(name, secure)}=${value}; ${flags}`;
}

export const tokenFrom = (cookieHeader: string | null, secure = false) => readCookie(cookieHeader, cookieName(NAME, secure));

/** Student cookies end with the browser session, because Chromebooks are shared. The server enforces expiry for everyone. */
export function sessionCookie(token: string | null, secure: boolean, role: Role = "teacher") {
  if (!token) return buildCookie(NAME, "", secure, 0);
  return buildCookie(NAME, token, secure, role === "student" ? null : sessionHours(role) * 3600);
}

/* ---------- sessions ---------- */

export const newToken = () => randomBytes(32).toString("base64url");
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Starts a fresh session. The one this browser held before, and the person's expired ones, are removed. */
export async function createAuthSession(
  db: Database, user: Pick<UserRecord, "id" | "role">, method: AuthSession["method"], previousToken: string | null = null,
): Promise<string> {
  const token = newToken();
  const now = nowIso();
  const stale = (await db.authSessions.list({ userId: user.id })).filter((s) => Date.parse(s.expiresAt) <= Date.now()).map((s) => s.id);
  if (previousToken) stale.push(hashToken(previousToken));
  await Promise.all([...new Set(stale)].map((id) => db.authSessions.delete(id)));
  await db.authSessions.put({
    id: hashToken(token), userId: user.id, method, createdAt: now, expiresAt: new Date(Date.now() + sessionHours(user.role) * HOUR).toISOString(),
  });
  return token;
}

/** Looked up on every request, so sign-out, expiry and deactivation take effect immediately. */
export async function authenticate(db: Database, token: string | null, roles?: Role[]): Promise<UserRecord> {
  const session = token ? await db.authSessions.get(hashToken(token)) : undefined;
  const valid = session && Date.parse(session.expiresAt) > Date.now() && (session.method !== "demo" || demoEnabled());
  const user = valid ? await db.users.get(session.userId) : undefined;
  if (!user || !user.active) throw new HttpError(401, "Sign in to continue.");
  if (roles && !roles.includes(user.role)) throw new HttpError(403, "Your role does not have access to this.");
  return user;
}
