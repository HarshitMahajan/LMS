import { canSwitchRole } from "@/server/demo";
import { handle, withUser } from "@/server/http";
import { school, userDto } from "@/server/services/common";

export const GET = handle(({ token }) =>
  withUser(token, undefined, async (db, user) => ({ user: await userDto(db, user), schoolName: (await school(db, user.schoolId)).name, demo: canSwitchRole(user) })));
