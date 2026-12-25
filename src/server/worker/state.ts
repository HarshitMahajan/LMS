import type { WorkerState } from "../store/types";

export const WORKER_STATE_ID = "main";
/** Holds the time until which no other worker may hand over inquiries, kept in `lastTickAt`. */
export const INQUIRY_LEASE_ID = "inquiries";
/** Long enough for hosts that call the cron route every minute or two. */
export const WORKER_SILENT_MS = 5 * 60_000;

export const workerRunning = (state: WorkerState | undefined, now = Date.now()) =>
  Boolean(state && now - Date.parse(state.lastTickAt) < WORKER_SILENT_MS);
