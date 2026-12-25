import { requireDemoAccess } from "@/server/demo";
import { handle } from "@/server/http";
import { userDto } from "@/server/services/common";
import { getRepository } from "@/server/store";
import { DEMO_SCHOOL_ID } from "@/server/store/seed";

/** DEMO ONLY: lists the seeded accounts for the sign-in picker. */
export const GET = handle(async ({ token }) => {
  await requireDemoAccess(token);
  return getRepository().transaction(async (db) => {
    const users = (await db.users.list({ schoolId: DEMO_SCHOOL_ID })).filter((user) => user.active);
    return Promise.all(users.map((user) => userDto(db, user)));
  });
});
