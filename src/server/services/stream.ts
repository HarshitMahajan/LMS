/** Server-sent "something changed" signal for a class. Access is rechecked on every tick. */
import type { Role } from "@/domain/enums";
import { authenticate } from "../auth";
import { HttpError } from "../errors";
import { getRepository } from "../store";
import { requireClass } from "./teacher";

/** Below the route's maxDuration, so a host never has to cut the stream off. */
const LIFETIME_MS = 240_000;
const AUDIENCE: Role[] = ["teacher", "school_admin"];

/** Every saved answer, assignment and flag action raises the class version, so a tick needs three small reads. */
async function classVersion(token: string | null, classId: string): Promise<number> {
  return getRepository().transaction(async (db) => {
    const user = await authenticate(db, token, AUDIENCE);
    await db.scope(user.schoolId);
    return (await requireClass(db, user, classId)).version;
  }, { roles: AUDIENCE });
}

/**
 * `reconnected` is true when the browser comes back after a drop: changes in between were missed, so it is told to refetch.
 * Idle and offline depend on the clock, not on a write; the page's own polling picks those up.
 */
export async function classStream(token: string | null, classId: string, signal: AbortSignal, intervalMs = 2000, reconnected = false, lifetimeMs = LIFETIME_MS): Promise<Response> {
  // Refuses with a normal error response before any stream is opened.
  let last = await classVersion(token, classId);
  const endsAt = Date.now() + lifetimeMs;
  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;
  const stop = () => {
    closed = true;
    clearTimeout(timer);
  };
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (text: string) => controller.enqueue(encoder.encode(text));
      const event = (type: string) => send(`data: ${JSON.stringify({ type, classId })}\n\n`);
      const close = () => {
        if (closed) return;
        stop();
        controller.close();
      };
      signal.addEventListener("abort", close);
      // The id makes the browser send Last-Event-ID when it reconnects.
      send(`retry: 3000\nid: ${last}\n: connected\n\n`);
      if (reconnected) event("class-changed");
      const tick = async () => {
        try {
          const next = await classVersion(token, classId);
          if (closed) return;
          if (next === last) send(": keep-alive\n\n");
          else event("class-changed");
          last = next;
          // The browser reconnects by itself and is told to refetch.
          if (Date.now() >= endsAt) return close();
        } catch (error) {
          if (closed) return;
          // One last message makes the client refetch and show the refusal.
          if (error instanceof HttpError) event("access-revoked");
          else console.error(error);
          return close();
        }
        timer = setTimeout(tick, intervalMs);
      };
      timer = setTimeout(tick, intervalMs);
    },
    cancel: stop,
  });
  return new Response(body, {
    headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", connection: "keep-alive", "x-accel-buffering": "no" },
  });
}
