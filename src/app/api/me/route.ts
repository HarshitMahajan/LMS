import { hashToken } from "@/server/auth";
import { canSwitchRole } from "@/server/demo";
import { handle, withUser } from "@/server/http";
import { school, userDto } from "@/server/services/common";

export const GET = handle(({ token }) =>
  withUser(token, undefined, async (db, user) => {
    const session = token ? await db.authSessions.get(hashToken(token)) : undefined;
    return { user: await userDto(db, user), schoolName: (await school(db, user.schoolId)).name, demo: canSwitchRole(user, session?.method) };
  }));
