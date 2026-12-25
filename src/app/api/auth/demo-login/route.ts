import { z } from "zod";
import { requireDemoAccess } from "@/server/demo";
import { HttpError } from "@/server/errors";
import { handle, readBody } from "@/server/http";
import { start } from "@/server/services/sign-in";
import { signedInResponse } from "@/server/signed-in";
import { getRepository } from "@/server/store";
import { DEMO_SCHOOL_ID } from "@/server/store/seed";

const body = z.object({ userId: z.string().min(1).max(120) });
/** The seeded school. Accounts in any other school are real and always need their own password, PIN or Google account. */
const DEMO_SCHOOL = DEMO_SCHOOL_ID;

/** DEMO ONLY: signs in as a seeded account without a password. */
export const POST = handle(async ({ req, token: previous }) => {
  await requireDemoAccess(previous);
  const { userId } = await readBody(req, body);
  const signedIn = await getRepository().transaction(async (db) => {
    const user = await db.users.get(userId);
    if (!user?.active || user.schoolId !== DEMO_SCHOOL) throw new HttpError(401, "That account cannot sign in.");
    return start(db, user, "demo", previous);
  });
  return signedInResponse(req, signedIn);
});
