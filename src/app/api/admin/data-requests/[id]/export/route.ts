import { handle, withUser } from "@/server/http";
import { exportDataRequest } from "@/server/services/admin";

export const GET = handle<{ id: string }>(async ({ token, params }) => {
  const records = await withUser(token, ["school_admin"], (db, user) => exportDataRequest(db, user, params.id));
  return new Response(JSON.stringify(records, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="student-records-${records.request.id.replace(/[^\w-]/g, "")}.json"`,
      "cache-control": "no-store",
    },
  });
});
