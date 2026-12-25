import { HttpError } from "@/server/errors";
import { handle, withUser } from "@/server/http";
import { compareReleases } from "@/server/services/authoring";

export const GET = handle(({ req, token }) => {
  const query = new URL(req.url).searchParams;
  return withUser(token, ["curriculum"], (db) => {
    const [from, to] = [query.get("from"), query.get("to")];
    if (!from || !to) throw new HttpError(400, "Choose two releases to compare.");
    return compareReleases(db, from, to);
  });
});
