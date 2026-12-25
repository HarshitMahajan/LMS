import { ApiError } from "@/lib/api";

export interface SenderState {
  /** Key of the request in flight, if any. */
  pending: string | null;
  /** `waiting` means the server was not reached and the same request is sent again on its own. */
  failure: { key: string; message: string; waiting: boolean } | null;
  /** The session moved on elsewhere and was reloaded. */
  conflict: boolean;
}

export const RETRY_MS = [3_000, 6_000, 12_000, 30_000];

/** One write at a time, with retries that can never record the same answer twice. */
export function createSender({ newId, reload, onChange, onOnline }: {
  newId: () => string;
  reload: () => Promise<void>;
  onChange: (state: SenderState) => void;
  /** Calls back when the device is online again; returns an unsubscribe. */
  onOnline: (callback: () => void) => () => void;
}) {
  const ids = new Map<string, string>();
  let busy = false;
  /** Set while a write waits for its next try: true sends it again, false gives it up. */
  let waiting: { key: string; wake: (again: boolean) => void } | null = null;
  let state: SenderState = { pending: null, failure: null, conflict: false };
  const set = (patch: Partial<SenderState>) => onChange((state = { ...state, ...patch }));

  const pause = (key: string, ms: number) => new Promise<boolean>((resolve) => {
    const wake = (again: boolean) => {
      clearTimeout(timer);
      stop();
      waiting = null;
      resolve(again);
    };
    const timer = setTimeout(() => wake(true), ms);
    const stop = onOnline(() => wake(true));
    waiting = { key, wake };
  });

  /**
   * `key` identifies the payload: retrying the same key sends the same request id. When the server can't be reached the
   * write is kept and sent again after a pause or as soon as the device is back online; the promise settles then.
   * A different key replaces a waiting write.
   */
  async function run<T>(key: string, send: (requestId: string) => Promise<T>): Promise<T | undefined> {
    if (busy) return undefined;
    if (waiting) {
      const same = waiting.key === key;
      waiting.wake(same);
      // The write that was waiting carries on and delivers its own result.
      if (same) return undefined;
    }
    const requestId = ids.get(key) ?? newId();
    ids.set(key, requestId);
    for (let attempt = 0; ; attempt++) {
      busy = true;
      set({ pending: key, failure: null, conflict: false });
      try {
        const result = await send(requestId);
        ids.delete(key);
        set({ pending: null });
        return result;
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) {
          ids.delete(key);
          await reload();
          set({ pending: null, conflict: true });
          return undefined;
        }
        const refused = e instanceof ApiError && e.status < 500;
        const message = refused ? e.message : "We couldn't reach the server, so this has not been saved yet.";
        set({ pending: null, failure: { key, message, waiting: !refused } });
        if (refused) return undefined;
      } finally {
        busy = false;
      }
      if (!(await pause(key, RETRY_MS[Math.min(attempt, RETRY_MS.length - 1)]))) return undefined;
    }
  }

  return {
    run,
    /** Sends a waiting write now. */
    retry: () => waiting?.wake(true),
    /** Clears old messages. A write that is still waiting is kept. */
    reset: () => set({ conflict: false, failure: state.failure?.waiting ? state.failure : null }),
    stop: () => waiting?.wake(false),
  };
}
