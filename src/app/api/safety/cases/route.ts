import { safetyCaseFilter } from "@/domain/contracts";
import { HttpError } from "@/server/errors";
import { handle, withUser } from "@/server/http";
import { safetyCases } from "@/server/services/staff";

export const GET = handle(({ req, token }) => {
  const status = safetyCaseFilter.safeParse(new URL(req.url).searchParams.get("status") ?? "all");
  if (!status.success) throw new HttpError(400, "status: choose open, acknowledged or all.");
  return withUser(token, ["safety"], (db, user) => safetyCases(db, user, status.data));
});
