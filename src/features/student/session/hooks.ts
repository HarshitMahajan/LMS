"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { api } from "@/lib/api";
import { newRequestId } from "@/lib/format";
import { createSender, type SenderState } from "./sender";

function subscribeOnline(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}
export const useOnline = () => useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);

export interface Sender extends SenderState {
  run: ReturnType<typeof createSender>["run"];
  retry: () => void;
  reset: () => void;
}

/** See `createSender`. `reload` must be stable: a new one starts a new sender. Also warns before leaving the page while something is unsent. */
export function useSender(reload: () => Promise<void>): Sender {
  const [state, setState] = useState<SenderState>({ pending: null, failure: null, conflict: false });
  const sender = useMemo(() => createSender({
    newId: newRequestId,
    reload,
    onChange: setState,
    onOnline: (callback) => {
      window.addEventListener("online", callback);
      return () => window.removeEventListener("online", callback);
    },
  }), [reload]);
  useEffect(() => () => sender.stop(), [sender]);

  const unsent = state.failure?.waiting ?? false;
  useEffect(() => {
    if (!unsent) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsent]);

  return { ...state, run: sender.run, retry: sender.retry, reset: sender.reset };
}

const HEARTBEAT_MS = 20_000;
const PRESENCE_MS = 30_000;

/**
 * Reports activity when the student does something on a visible page, plus a passive "page is still open"
 * beat so the teacher can tell idle apart from offline.
 */
export function useHeartbeat(sessionId: string, active: boolean) {
  const last = useRef(0);
  useEffect(() => {
    if (!active) return;
    const beat = () => {
      if (document.visibilityState !== "visible" || Date.now() - last.current < HEARTBEAT_MS) return;
      last.current = Date.now();
      // A missed heartbeat only affects presence; saved work is unaffected.
      api.heartbeat(sessionId).catch(() => {});
    };
    const events = ["pointerdown", "keydown", "input", "wheel", "touchmove"] as const;
    events.forEach((name) => window.addEventListener(name, beat, { passive: true }));
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") api.heartbeat(sessionId, true).catch(() => {});
    }, PRESENCE_MS);
    return () => {
      window.clearInterval(timer);
      events.forEach((name) => window.removeEventListener(name, beat));
    };
  }, [sessionId, active]);
}
