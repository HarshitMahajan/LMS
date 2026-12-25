/** Whether demo sign-in may work here. In production it needs DEMO_MODE and a database that holds no school but the demo one. */
import { demoEnabled, setDemoClear } from "./auth";
import { HttpError } from "./errors";
import { logError } from "./log";
import { getRepository } from "./store";
import { DEMO_SCHOOL_ID } from "./store/seed";

const RECHECK_MS = 10_000;
let checkedAt = 0;

/** Asks the database again when the last answer is old. Anything but a clear yes, including an error, turns demo mode off. */
export async function refreshDemo(force = false): Promise<void> {
  if (process.env.NODE_ENV !== "production" || process.env.DEMO_MODE !== "true") return;
  if (!force && Date.now() - checkedAt < RECHECK_MS) return;
  try {
    const schools = await getRepository().transaction((db) => db.schools.list());
    setDemoClear(schools.length > 0 && schools.every((s) => s.id === DEMO_SCHOOL_ID));
    checkedAt = Date.now();
  } catch (error) {
    setDemoClear(false);
    logError("demo.check_failed", error);
  }
}

export async function requireDemo(): Promise<void> {
  await refreshDemo(true);
  if (!demoEnabled()) throw new HttpError(403, "Demo sign-in is turned off on this deployment.");
}
