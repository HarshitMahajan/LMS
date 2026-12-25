import { retireBody } from "@/domain/authoring";
import { refreshCurriculum } from "@/server/curriculum/registry";
import { handle, readBody, withUser } from "@/server/http";
import { retireItem } from "@/server/services/authoring";
import { getRepository } from "@/server/store";

export const POST = handle<{ id: string }>(async ({ req, token, params }) => {
  const body = await readBody(req, retireBody);
  const result = await withUser(token, ["curriculum"], (db, user) => retireItem(db, user, params.id, body));
  await refreshCurriculum(getRepository(), true);
  return result;
});
