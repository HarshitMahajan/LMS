import { emailConfigured } from "@/server/email";
import { handle } from "@/server/http";
import { logError } from "@/server/log";
import { getRepository } from "@/server/store";
import { authoredProvider, getTutorProvider } from "@/server/tutor/provider";
import { inSystem } from "@/server/worker/scope";
import { checkCronSecret } from "@/server/worker/secret";
import { WORKER_STATE_ID, workerRunning } from "@/server/worker/state";

const TIMEOUT_MS = 4000;

async function readWorker() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("Storage timed out")), TIMEOUT_MS); });
    return { reachable: true, state: await Promise.race([inSystem(getRepository(), (db) => db.workerState.get(WORKER_STATE_ID)), timeout]) };
  } catch (error) {
    logError("health.storage_unreachable", error);
    return { reachable: false, state: undefined };
  } finally {
    clearTimeout(timer);
  }
}

/** Anyone gets up or down. The parts need the cron secret, and are booleans and an age only. */
export const GET = handle(async ({ req }) => {
  const { reachable, state } = await readWorker();
  const options = { status: reachable ? 200 : 503, headers: { "cache-control": "no-store" } };
  const status = reachable ? "ok" : "unavailable";
  if (checkCronSecret(req) !== "ok") return Response.json({ status }, options);
  return Response.json({
    status, storage: reachable, emailConfigured: emailConfigured(), tutorConfigured: getTutorProvider() !== authoredProvider,
    worker: { running: workerRunning(state), lastTickAgeSeconds: state ? Math.max(0, Math.round((Date.now() - Date.parse(state.lastTickAt)) / 1000)) : null },
  }, options);
});
