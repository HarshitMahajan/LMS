"use client";

import { useState } from "react";
import { Download01, Printer } from "@untitledui/icons";
import { Table } from "@/components/application/table/table";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/select-native";
import { PageHeader } from "@/components/shell/page-header";
import { Card, CardBody, CardHeader, Stat } from "@/components/ui/card";
import { Empty, ErrorState, Loading, StaleBanner } from "@/components/ui/states";
import type { Report } from "@/domain/contracts";
import { percentOf, REPORT_PRESETS, reportGaps, reportMetrics } from "@/domain/rules/reporting";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/use-query";
import { classPath, learnerPath, PrintLayout, summaryPath, TextLink, useClassName } from "./shared";

/** Formats a report boundary in the report's own time zone. Bare dates are not shifted. */
function formatDay(value: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: value.length === 10 ? "UTC" : timeZone }).format(new Date(value));
}

const COLUMNS = [
  "Student", "Eligible", "Sessions", "Active min", "Attempts", "Weeks participated", "Placement", "New mastery", "Retained", "Absence", "Roster change", "Missing data",
];

function WeeksCard({ report }: { report: Report }) {
  const day = (value: string) => formatDay(value, report.timeZone);
  return (
    <Card className="overflow-hidden">
      <CardHeader title="By week" description="School weeks in this range. A student with no activity in a week counts as absent that week." />
      <Table aria-label="Report by week" size="sm">
        <Table.Header>
          <Table.Head id="week" label="Week" isRowHeader />
          <Table.Head id="eligible" label="Eligible" />
          <Table.Head id="participated" label="Participated" />
          <Table.Head id="progressed" label="Validated a new skill" />
          <Table.Head id="absent" label="Absent" />
        </Table.Header>
        <Table.Body>
          {report.weeks.map((w) => (
            <Table.Row key={w.start} id={w.start}>
              <Table.Cell className="min-w-44">{`${day(w.start)} to ${day(w.end)}${w.complete ? "" : " (part week)"}`}</Table.Cell>
              <Table.Cell className="tabular-nums">{w.eligible}</Table.Cell>
              <Table.Cell className="whitespace-nowrap tabular-nums">{[w.participated, percentOf(w.participated, w.eligible)].filter((v) => v !== null).join(" · ")}</Table.Cell>
              <Table.Cell className="tabular-nums">{w.progressed}</Table.Cell>
              <Table.Cell className="tabular-nums">{w.absent}</Table.Cell>
            </Table.Row>
          ))}
        </Table.Body>
      </Table>
    </Card>
  );
}

function Results({ classId, report }: { classId: string; report: Report }) {
  const { participation: week, timeZone } = report;
  const metrics = reportMetrics(report);
  return (
    <>
      <p className="text-sm text-tertiary">
        {formatDay(report.from, timeZone)} to {formatDay(report.to, timeZone)} · Time zone {timeZone} · {report.eligible} eligible students
        {week.weekStart && week.weekEnd && ` · Weekly participation is for ${formatDay(week.weekStart, timeZone)} to ${formatDay(week.weekEnd, timeZone)}${week.complete ? "" : ", a part week"}`}
      </p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {metrics.map((m) => <Stat key={m.key} label={m.label} value={`${m.count} of ${m.of}`} hint={m.percent ?? m.none} />)}
      </div>
      {report.weeks.length > 0 && <WeeksCard report={report} />}
      <Card>
        <CardHeader title="Absent and missing data" description="Counted apart from results, so a gap is never read as a low score." />
        <dl className="grid gap-x-6 px-4 py-2 text-sm sm:grid-cols-2 md:px-6">
          {reportGaps(report).map((g) => (
            <div key={g.key} className="flex justify-between gap-4 py-2">
              <dt className="text-secondary">{g.label}</dt>
              <dd className="font-semibold text-primary tabular-nums">{g.count}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <Card className="overflow-hidden">
        <CardHeader title="By student" />
        {report.rows.length === 0 ? (
          <Empty title="No students in this report" />
        ) : (
          <Table aria-label="Report by student" size="sm">
            <Table.Header>
              {[
                ...COLUMNS.map((c, i) => <Table.Head key={c} id={c} label={c} isRowHeader={i === 0} />),
                <Table.Head key="Summary" id="Summary" label="Summary" className="print:hidden" />,
              ]}
            </Table.Header>
            <Table.Body>
              {report.rows.map((r) => (
                <Table.Row key={r.studentId} id={r.studentId}>
                  <Table.Cell className="whitespace-nowrap">
                    {/* The learner page needs a current enrollment. */}
                    {r.eligible ? <TextLink href={learnerPath(classId, r.studentId)}>{r.name}</TextLink> : r.name}
                  </Table.Cell>
                  <Table.Cell>{r.eligible ? "Yes" : "No"}</Table.Cell>
                  <Table.Cell className="tabular-nums">{r.sessions}</Table.Cell>
                  <Table.Cell className="tabular-nums">{r.activeMinutes}</Table.Cell>
                  <Table.Cell className="tabular-nums">{r.attempts}</Table.Cell>
                  <Table.Cell className="tabular-nums">{r.qualifyingWeeks}</Table.Cell>
                  <Table.Cell>{r.placementDone ? "Finished" : "Not finished"}</Table.Cell>
                  <Table.Cell className="tabular-nums">{r.newMastery}</Table.Cell>
                  <Table.Cell className="tabular-nums">{r.retained}</Table.Cell>
                  <Table.Cell className="min-w-32">{r.absence ?? "None"}</Table.Cell>
                  <Table.Cell className="min-w-32">{r.rosterChange ?? "None"}</Table.Cell>
                  <Table.Cell className="min-w-40">{r.missing ?? "None"}</Table.Cell>
                  <Table.Cell className="whitespace-nowrap print:hidden">
                    {r.eligible ? <TextLink href={summaryPath(classId, r.studentId)}>Print view<span className="sr-only"> for {r.name}</span></TextLink> : "Not available"}
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        )}
      </Card>
      <Card>
        <CardHeader title="Definitions" description="Eligible means enrolled in the class, active, and authorized to use the product during the period." />
        <CardBody>
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            {metrics.map((m) => (
              <div key={m.key}>
                <dt className="font-semibold text-primary">{m.label}</dt>
                <dd className="mt-0.5 text-tertiary">{m.definition}</dd>
              </div>
            ))}
          </dl>
        </CardBody>
      </Card>
    </>
  );
}

const CUSTOM = "custom";

export function ReportsView({ classId }: { classId: string }) {
  const className = useClassName(classId);
  const [preset, setPreset] = useState<string>("last_4_weeks");
  const [range, setRange] = useState({ from: "", to: "" });
  const custom = preset === CUSTOM;
  const valid = !custom || (range.from !== "" && range.to !== "" && range.from <= range.to);
  const { data, error, stale, refetch } = useQuery(`report:${classId}:${preset}:${custom ? `${range.from}:${range.to}` : ""}`, () =>
    !valid ? Promise.resolve(null) : custom ? api.report(classId, range.from, range.to) : api.reportPreset(classId, preset),
  );
  // Presets resolve to dates in the school's time zone on the server; downloads repeat those exact dates.
  const from = data?.from.slice(0, 10) ?? "";
  const to = data?.to.slice(0, 10) ?? "";

  function choose(next: string) {
    if (next === CUSTOM && data) setRange({ from, to });
    setPreset(next);
  }

  return (
    <>
      <PrintLayout />
      <PageHeader
        breadcrumbs={[{ label: "Classes", href: "/teacher" }, { label: className, href: classPath(classId) }, { label: "Reports" }]}
        title="Class report"
        description={`${className}. Participation, independently validated skills and delayed retention.`}
        actions={
          valid && data ? (
            <>
              <Button color="secondary" iconLeading={Download01} href={api.reportCsvUrl(classId, from, to)} download>Student CSV</Button>
              <Button color="secondary" iconLeading={Download01} href={api.reportSummaryCsvUrl(classId, from, to)} download>Class totals CSV</Button>
              <Button iconLeading={Printer} onClick={() => window.print()}>Print</Button>
            </>
          ) : undefined
        }
      />
      <div className="grid max-w-2xl gap-3 sm:grid-cols-3 print:hidden">
        <NativeSelect
          label="Date range"
          value={preset}
          onChange={(e) => choose(e.target.value)}
          options={[...Object.entries(REPORT_PRESETS).map(([value, label]) => ({ value, label })), { value: CUSTOM, label: "Custom dates" }]}
        />
        {custom && (
          <>
            <Input type="date" label="From" value={range.from} onChange={(value) => setRange((r) => ({ ...r, from: value }))} />
            <Input type="date" label="To" value={range.to} onChange={(value) => setRange((r) => ({ ...r, to: value }))} />
          </>
        )}
      </div>
      <StaleBanner show={stale && !!data} />
      {!valid ? (
        <p role="alert" className="text-sm font-medium text-error-primary">
          {range.from && range.to ? "Choose a start date that is on or before the end date." : "Choose a start date and an end date."}
        </p>
      ) : data ? (
        <Results classId={classId} report={data} />
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : (
        <Loading label="Loading report" />
      )}
      <p className="hidden text-sm text-tertiary print:block">Contains student information. Share only with people authorized to see it.</p>
    </>
  );
}
