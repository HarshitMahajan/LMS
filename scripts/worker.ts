/** Long-running background worker: `npm run worker`. Stop it with Ctrl+C or SIGTERM; the current pass finishes first. */
import { loadEnvConfig } from "@next/env";

async function main() {
  // Same .env files as the web server, loaded before any module reads them.
  loadEnvConfig(process.cwd());
  if (!process.env.DATABASE_URL) {
    console.error("The worker needs DATABASE_URL. Without a database each process has its own memory, so there is nothing to work on here. For the in-memory demo, call GET /api/cron/tick on the running server instead.");
    process.exit(1);
  }
  const [{ getRepository }, { runTick }, { log, logError }] = await Promise.all([
    import("../src/server/store"), import("../src/server/worker/tick"), import("../src/server/log"),
  ]);

  const seconds = Number(process.env.WORKER_INTERVAL_SECONDS);
  const interval = (Number.isFinite(seconds) && seconds >= 5 ? seconds : 30) * 1000;
  let stopping = false;
  let wake = () => {};
  const stop = () => {
    // A second signal means "now". Unrecorded sends are safe to repeat.
    if (stopping) process.exit(1);
    stopping = true;
    wake();
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);

  log("info", "worker.started", { durationMs: interval });
  while (!stopping) {
    try {
      await runTick(getRepository(), new Date());
    } catch (error) {
      logError("worker.tick_failed", error);
    }
    if (stopping) break;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, interval);
      wake = () => { clearTimeout(timer); resolve(); };
    });
  }
  log("info", "worker.stopped");
  // Open database connections would otherwise keep the process alive.
  process.exit(0);
}

void main();
