/** Sign-in for people outside the demo school, whom demo sign-in refuses on purpose. */
import { buildCookie, createAuthSession } from "@/server/auth";
import { getRepository } from "@/server/store";

export async function sessionFor(userId: string): Promise<string> {
  const token = await getRepository().transaction(async (db) => createAuthSession(db, (await db.users.get(userId))!, "password"));
  return buildCookie("keystone_session", token, false, null).split(";")[0];
}
