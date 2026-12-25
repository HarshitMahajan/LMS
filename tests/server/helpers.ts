/** Drives the real route handlers the way the browser client does. */
import { expect } from "vitest";
import * as login from "@/app/api/auth/demo-login/route";
import * as reset from "@/app/api/demo/reset/route";
import * as advanceRoute from "@/app/api/sessions/[id]/advance/route";
import * as responsesRoute from "@/app/api/sessions/[id]/responses/route";
import * as sessionRoute from "@/app/api/sessions/[id]/route";
import * as submitRoute from "@/app/api/sessions/[id]/submit/route";
import * as tutorRoute from "@/app/api/sessions/[id]/tutor/route";
import * as todayRoute from "@/app/api/students/me/today/route";
import type { RespondResult, Session, Today } from "@/domain/contracts";
import { getItem } from "@/server/curriculum/release";

type Handler<P> = (req: Request, context: { params: Promise<P> }) => Promise<Response>;

export async function call<T, P = Record<string, never>>(
  handler: Handler<P>,
  options: { cookie?: string; params?: P; body?: unknown; query?: string; signal?: AbortSignal } = {},
): Promise<{ status: number; data: T; response: Response }> {
  const request = new Request(`http://localhost/api/test${options.query ?? ""}`, {
    method: options.body === undefined ? "GET" : "POST",
    headers: { ...(options.cookie ? { cookie: options.cookie } : {}), "content-type": "application/json" },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: options.signal,
  });
  const response = await handler(request, { params: Promise.resolve((options.params ?? {}) as P) });
  const type = response.headers.get("content-type") ?? "";
  const data = type.includes("json") ? await response.json() : type.includes("event-stream") ? null : await response.text();
  return { status: response.status, data: data as T, response };
}

export async function signIn(userId: string): Promise<string> {
  const { status, response } = await call(login.POST, { body: { userId } });
  expect(status).toBe(200);
  return response.headers.get("set-cookie")!.split(";")[0];
}

export const resetDemo = () => call(reset.POST, { body: {} });

let counter = 0;
export const requestId = () => `test-request-${++counter}`;

export function student(cookie: string) {
  const ok = async <T>(promise: Promise<{ status: number; data: T }>) => {
    const { status, data } = await promise;
    expect(status, JSON.stringify(data)).toBe(200);
    return data;
  };
  const api = {
    today: () => ok(call<Today>(todayRoute.GET, { cookie })),
    session: (id: string) => ok(call<Session, { id: string }>(sessionRoute.GET, { cookie, params: { id } })),
    advance: (id: string) => ok(call<Session, { id: string }>(advanceRoute.POST, { cookie, params: { id }, body: {} })),
    submit: (id: string) => ok(call<Session, { id: string }>(submitRoute.POST, { cookie, params: { id }, body: {} })),
    respondRaw: (session: Session, itemId: string, answer: string, extra: { requestId?: string; unsure?: boolean; revision?: number } = {}) =>
      call<RespondResult, { id: string }>(responsesRoute.POST, {
        cookie, params: { id: session.id }, body: { requestId: requestId(), itemId, answer, revision: session.revision, ...extra },
      }),
    tutorRaw: (id: string, body: { intent: "hint" | "example" | "message"; message?: string; requestId?: string }) =>
      call<Session & { error?: string }, { id: string }>(tutorRoute.POST, { cookie, params: { id }, body: { requestId: requestId(), ...body } }),
    respond: async (session: Session, itemId: string, answer: string) => ok(api.respondRaw(session, itemId, answer)),
    /** Answers every practice question correctly. */
    async practise(session: Session) {
      let current = session;
      while (current.item) current = (await api.respond(current, current.item.id, getItem(current.item.id)!.answer)).session;
      return current;
    },
    /** Answers a check or follow-up with exactly `correct` right answers. */
    async answer(session: Session, correct: number) {
      let current = session;
      for (const [index, item] of session.items.entries()) {
        const key = getItem(item.id)!;
        const wrong = item.choices ? item.choices.find((c) => c.id !== key.answer)!.id : "999999";
        const result = await api.respond(current, item.id, index < correct ? key.answer : wrong);
        expect(result.feedback).toBeNull();
        current = result.session;
      }
      return current;
    },
  };
  return api;
}

/** No answer key, hint or misconception may appear in anything a student receives. */
export function expectNoKeys(payload: unknown) {
  const text = JSON.stringify(payload);
  for (const field of ["\"hints\"", "\"misconceptions\"", "\"alternateExample\"", "\"explanation\"", "\"family\""]) expect(text).not.toContain(field);
  expect(text).not.toMatch(/"answer":"(?![^"]* )[^"]*","(prompt|responseType)"/);
}
