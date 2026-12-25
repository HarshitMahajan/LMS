import { z } from "zod";
import { handle, readBody, withUser } from "@/server/http";
import { heartbeat } from "@/server/services/learning";

const body = z.object({ passive: z.boolean().optional() });

export const POST = handle<{ id: string }>(async ({ req, token, params }) => {
  const { passive = false } = await readBody(req, body);
  return withUser(token, ["student"], (db, user) => heartbeat(db, user, params.id, passive));
});
