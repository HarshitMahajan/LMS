import { handle, withUser } from "@/server/http";
import { alertSettings } from "@/server/services/staff";
import { getRepository } from "@/server/store";
import { inSystem } from "@/server/worker/scope";
import { WORKER_STATE_ID, workerRunning } from "@/server/worker/state";

/** Whether alerts can reach anyone right now. */
export const GET = handle(async ({ token }) => {
  const settings = await withUser(token, ["safety"], alertSettings);
  // The worker's state belongs to no school, so it is out of reach inside the user's own transaction.
  const worker = await inSystem(getRepository(), (db) => db.workerState.get(WORKER_STATE_ID));
  return { ...settings, workerRunning: workerRunning(worker), workerLastRunAt: worker?.lastTickAt ?? null };
});
