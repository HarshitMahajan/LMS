import { HttpError } from "@/server/errors";
import { handle } from "@/server/http";
import { getRepository } from "@/server/store";
import { checkCronSecret } from "@/server/worker/secret";
import { runTick } from "@/server/worker/tick";

/** Time for a tick that has to wait on a slow email service. */
export const maxDuration = 60;

/** For hosts with scheduled requests instead of a long-running worker. Safe to call while a worker is running. */
export const GET = handle(async ({ req }) => {
  const access = checkCronSecret(req);
  if (access === "unset") throw new HttpError(404, "Not found.");
  if (access === "wrong") throw new HttpError(401, "Not authorized.");
  return runTick(getRepository(), new Date());
});
