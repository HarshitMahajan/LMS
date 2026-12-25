"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "./api";

export interface Query<T> {
  data: T | undefined;
  error: ApiError | undefined;
  loading: boolean;
  /** True when a background refresh failed and `data` may be out of date. */
  stale: boolean;
  refetch: () => Promise<void>;
  setData: (data: T) => void;
}

/**
 * Minimal data hook: loads on mount and when `key` changes, optionally polls, refetches on focus,
 * and listens to a server-sent event stream that signals "something changed".
 */
export function useQuery<T>(key: string, fetcher: () => Promise<T>, options: { intervalMs?: number; streamUrl?: string } = {}): Query<T> {
  const [state, setState] = useState<{ key: string; data?: T; error?: ApiError; stale: boolean }>({ key, stale: false });
  const fetcherRef = useRef(fetcher);
  const latest = useRef(0);
  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  const refetch = useCallback(async () => {
    const ticket = ++latest.current;
    try {
      const data = await fetcherRef.current();
      if (ticket === latest.current) setState({ key, data, stale: false });
    } catch (e) {
      if (ticket !== latest.current) return;
      const error = e instanceof ApiError ? e : new ApiError(0, "You appear to be offline.");
      // Keep old data on transient failures, but never after access is refused.
      const revoked = error.status === 401 || error.status === 403 || error.status === 404;
      setState((prev) => ({ key, data: revoked || prev.key !== key ? undefined : prev.data, error, stale: true }));
    }
  }, [key]);

  useEffect(() => {
    void Promise.resolve().then(refetch);
    const onFocus = () => void refetch();
    window.addEventListener("focus", onFocus);
    const timer = options.intervalMs ? window.setInterval(refetch, options.intervalMs) : undefined;
    const stream = options.streamUrl ? new EventSource(options.streamUrl, { withCredentials: true }) : undefined;
    if (stream) stream.onmessage = () => void refetch();
    return () => {
      window.removeEventListener("focus", onFocus);
      if (timer) window.clearInterval(timer);
      stream?.close();
    };
  }, [refetch, options.intervalMs, options.streamUrl]);

  const current = state.key === key ? state : { data: undefined, error: undefined, stale: false };
  const setData = useCallback((data: T) => {
    latest.current++;
    setState({ key, data, stale: false });
  }, [key]);

  return { data: current.data, error: current.error, loading: current.data === undefined && !current.error, stale: current.stale, refetch, setData };
}
