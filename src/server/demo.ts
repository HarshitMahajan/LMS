/** Whether demo sign-in may work here. In production it needs DEMO_MODE and a database that holds no school but the demo one. */
import { createHash, timingSafeEqual } from "node:crypto";
import { authenticate, demoEnabled, hashToken, setDemoClear } from "./auth";
import { HttpError } from "./errors";
import { logError } from "./log";
import { getRepository } from "./store";
import { DEMO_SCHOOL_ID } from "./store/seed";
import type { AuthSession, UserRecord } from "./store/types";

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

/** With a shared demo account set up, the demo opens only through it: no picker, and nothing for people who are not signed in with it. */
export const demoLocked = () => Boolean(process.env.DEMO_ACCOUNT_EMAIL?.trim() && process.env.DEMO_ACCOUNT_PASSWORD);

export const canSwitchRole = (user: Pick<UserRecord, "schoolId">, method: AuthSession["method"] | undefined) =>
  demoEnabled() && user.schoolId === DEMO_SCHOOL_ID && (method === "demo" || !demoLocked());

/** For the demo routes: choosing a person, listing them and resetting. */
export async function requireDemoAccess(token: string | null): Promise<void> {
  await requireDemo();
  if (!demoLocked()) return;
  const method = await getRepository().transaction(async (db) => {
    await authenticate(db, token);
    return (await db.authSessions.get(hashToken(token!)))?.method;
  });
  if (method !== "demo") throw new HttpError(403, "Sign in with the demo account to do that.");
}

const digest = (value: string) => createHash("sha256").update(value).digest();

/**
 * One shared sign-in for the demo school, from DEMO_ACCOUNT_EMAIL and DEMO_ACCOUNT_PASSWORD. It is a setting and not a stored
 * account, so a demo reset keeps it, and it stops working together with demo sign-in once the database holds a real school.
 */
export async function isDemoAccount(email: string, password: string): Promise<boolean> {
  const wanted = { email: process.env.DEMO_ACCOUNT_EMAIL?.trim().toLowerCase(), password: process.env.DEMO_ACCOUNT_PASSWORD };
  if (!wanted.email || !wanted.password || email.trim().toLowerCase() !== wanted.email) return false;
  if (!timingSafeEqual(digest(password), digest(wanted.password))) return false;
  await refreshDemo(true);
  return demoEnabled();
}
