import { handle, withUser } from "@/server/http";
import { exportDraft } from "@/server/services/authoring";

/** Holds answer keys, so every download is recorded in the audit log. */
export const GET = handle(async ({ req, token }) => {
  const scope = new URL(req.url).searchParams.get("scope") === "all" ? "all" : "changed";
  const file = await withUser(token, ["curriculum"], (db, user) => exportDraft(db, user, scope));
  return new Response(JSON.stringify(file, null, 2), {
    headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="curriculum-draft-${scope}.json"`, "cache-control": "no-store" },
  });
});
