import { z } from "zod";
import { HttpError } from "@/server/errors";
import { handle, withUser } from "@/server/http";
import { overview } from "@/server/services/admin";

const window = z.enum(["7", "30", "90"]);

export const GET = handle(({ req, token }) => {
  const days = window.safeParse(new URL(req.url).searchParams.get("days") ?? "30");
  return withUser(token, ["school_admin"], (db, user) => {
    if (!days.success) throw new HttpError(400, "days must be 7, 30 or 90.");
    return overview(db, user, Number(days.data));
  });
});
