import { handle, withUser } from "@/server/http";
import { audit } from "@/server/services/common";
import { buildReport, reportCsv, reportSummaryCsv } from "@/server/services/report";
import { requireClass } from "@/server/services/teacher";

/** Built on request from current data, so access is checked at the moment of the download and no file is left behind. */
export const GET = handle<{ id: string }>(({ req, token, params }) => {
  const range = Object.fromEntries(new URL(req.url).searchParams);
  const summary = range.part === "summary";
  return withUser(token, ["teacher", "school_admin"], async (db, user) => {
    const room = await requireClass(db, user, params.id);
    const report = await buildReport(db, room, range);
    await audit(db, user, room.schoolId, "report.exported", `${room.name}, ${summary ? "class totals" : "students"}, ${report.from} to ${report.to}`);
    return new Response(summary ? reportSummaryCsv(report) : reportCsv(report), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="class-report-${summary ? "totals-" : ""}${report.from}-to-${report.to}.csv"`,
        "cache-control": "no-store",
      },
    });
  });
});
