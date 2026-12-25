/** Route handler plumbing: authentication, body validation and the {error} response shape. */
import type { z } from "zod";
import type { Role } from "@/domain/enums";
import { refreshCurriculum } from "./curriculum/registry";
import { assertSameOrigin, authenticate, isSecure, tokenFrom } from "./auth";
import { refreshDemo } from "./demo";
import { HttpError } from "./errors";
import { logError, routeOf } from "./log";
import { getRepository } from "./store";
import type { Database } from "./store/repository";
import type { UserRecord } from "./store/types";

export interface Context<P> {
  req: Request;
  params: P;
  token: string | null;
}

const NO_STORE = { "cache-control": "no-store" };

export function handle<P = Record<string, never>>(fn: (context: Context<P>) => Promise<unknown>) {
  return async (req: Request, context: { params: Promise<P> }): Promise<Response> => {
    // Read request data before anything else so Next.js never prerenders an API response at build time.
    const cookie = req.headers.get("cookie");
    try {
      assertSameOrigin(req);
      const token = tokenFrom(cookie, isSecure(req));
      if (token) await refreshDemo();
      const result = await fn({ req, params: await context.params, token });
      return result instanceof Response ? result : Response.json(result, { headers: NO_STORE });
    } catch (error) {
      if (error instanceof HttpError) return Response.json({ error: error.message }, { status: error.status, headers: NO_STORE });
      const requestId = crypto.randomUUID();
      logError("request.failed", error, { requestId, method: req.method, route: routeOf(req.url) });
      return Response.json({ error: "Something went wrong on our side. Try again.", requestId }, { status: 500, headers: { ...NO_STORE, "x-request-id": requestId } });
    }
  };
}

export const MAX_BODY_BYTES = 64 * 1024;

/** Counts while reading, because Content-Length may be missing or wrong, and stops at the limit. */
async function readText(req: Request, maxBytes: number): Promise<string> {
  const tooLarge = () => new HttpError(413, `That is too much to send at once. The limit here is ${maxBytes >= 1_000_000 ? `${maxBytes / 1_000_000} MB` : `${Math.floor(maxBytes / 1024)} KB`}.`);
  if (Number(req.headers.get("content-length") ?? 0) > maxBytes) throw tooLarge();
  if (!req.body) return "";
  const reader = req.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > maxBytes) {
      void reader.cancel().catch(() => {});
      throw tooLarge();
    }
    text += decoder.decode(value, { stream: true });
  }
}

/** Routes that take files pass a larger limit of their own. */
export async function readBody<S extends z.ZodType>(req: Request, schema: S, maxBytes = MAX_BODY_BYTES): Promise<z.infer<S>> {
  const text = await readText(req, maxBytes);
  let json: unknown = {};
  try {
    if (text) json = JSON.parse(text);
  } catch {
    throw new HttpError(400, "The request body is not valid JSON.");
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new HttpError(400, `${issue.path.join(".") || "body"}: ${issue.message}`);
  }
  return parsed.data;
}

/** One transaction with a freshly authorized user, limited to that user's school. `fn` may run again, see Repository. */
export async function withUser<T>(token: string | null, roles: Role[] | undefined, fn: (db: Database, user: UserRecord) => Promise<T>): Promise<T> {
  const repository = getRepository();
  if (token) await refreshCurriculum(repository);
  return repository.transaction(async (db) => {
    const user = await authenticate(db, token, roles);
    await db.scope(user.schoolId);
    return fn(db, user);
  }, { roles });
}
