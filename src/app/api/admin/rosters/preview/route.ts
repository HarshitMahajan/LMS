import { rosterPreviewBody } from "@/domain/contracts";
import { handle, readBody, withUser } from "@/server/http";
import { rosterPreview } from "@/server/services/admin";

/** 200,000 characters of names, with their escapes and accents. */
const MAX_BYTES = 1_000_000;

export const POST = handle(async ({ req, token }) => {
  const { classId, csv } = await readBody(req, rosterPreviewBody, MAX_BYTES);
  return withUser(token, ["school_admin"], (db, user) => rosterPreview(db, user, classId, csv));
});
