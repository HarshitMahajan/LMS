"use client";

import { useState } from "react";
import { ButtonGroup, ButtonGroupItem } from "@/components/base/button-group/button-group";
import { Button } from "@/components/base/buttons/button";
import { Table, TableCard } from "@/components/application/table/table";
import { PageHeader } from "@/components/shell/page-header";
import { Stat } from "@/components/ui/card";
import { Empty, ErrorState, Loading, StaleBanner } from "@/components/ui/states";
import { api } from "@/lib/api";
import { formatPercent } from "@/lib/format";
import { useQuery } from "@/lib/use-query";
import { SetupChecklist } from "./setup-checklist";
import { TrendCard } from "./trend-chart";

export function Report() {
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const { data, error, loading, stale, refetch } = useQuery(`admin-overview-${days}`, () => api.adminOverview(days));

  return (
    <>
      <PageHeader
        title="School report"
        description={data ? `${data.schoolName} · last ${data.days} days` : `Last ${days} days`}
        actions={
          <ButtonGroup size="sm" aria-label="Report window" selectedKeys={[String(days)]} disallowEmptySelection onSelectionChange={(k) => setDays(Number([...k][0]) as 7 | 30 | 90)}>
            <ButtonGroupItem id="7">7 days</ButtonGroupItem>
            <ButtonGroupItem id="30">30 days</ButtonGroupItem>
            <ButtonGroupItem id="90">90 days</ButtonGroupItem>
          </ButtonGroup>
        }
      />
      <SetupChecklist />
      {loading && <Loading label="Loading the school report" />}
      {error && !data && <ErrorState error={error} onRetry={refetch} />}
      {data && (
        <>
          <StaleBanner show={stale} />
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Students active" value={`${data.activeStudents} of ${data.eligible}`} hint={data.eligible ? `${formatPercent(data.activeStudents / data.eligible)} of eligible students` : "No eligible students"} />
            <Stat label="Skills validated" value={data.skillsValidated} hint={`Across ${data.eligible} eligible students`} />
            <Stat label="Checks passed" value={`${data.checksPassed} of ${data.checksSubmitted}`} hint={data.checksSubmitted ? `${formatPercent(data.checksPassed / data.checksSubmitted)} of submitted checks` : "No checks submitted"} />
            <Stat label="Active minutes" value={data.activeMinutes.toLocaleString("en-US")} hint={data.activeStudents ? `About ${Math.round(data.activeMinutes / data.activeStudents)} per active student` : "No active students"} />
          </div>
          <p className="text-sm text-tertiary">
            Eligible means rostered and authorized for this window. Active minutes are an estimate of engaged time, reported separately from validated skills.
          </p>
          <TableCard.Root>
            <TableCard.Header title="Class comparison" description="Classes differ in size and schedule, so compare with the counts." />
            <Table aria-label="Class comparison" size="sm">
              <Table.Header>
                <Table.Head id="name" label="Class" isRowHeader />
                <Table.Head id="teacher" label="Teacher" />
                <Table.Head id="active" label="Active of rostered" />
                <Table.Head id="validated" label="Skills validated" />
                <Table.Head id="minutes" label="Active minutes" />
              </Table.Header>
              <Table.Body renderEmptyState={() => <Empty title="No classes" description="Create a class to start seeing participation here." action={<Button color="secondary" href="/admin/classes">Go to classes</Button>} />}>
                {data.classes.map((c) => (
                  <Table.Row key={c.id} id={c.id}>
                    <Table.Cell className="font-medium text-primary">{c.name}</Table.Cell>
                    <Table.Cell>{c.teacher}</Table.Cell>
                    <Table.Cell>{c.active} of {c.students}{c.students > 0 && ` (${formatPercent(c.active / c.students)})`}</Table.Cell>
                    <Table.Cell>{c.validated}</Table.Cell>
                    <Table.Cell>{c.minutes.toLocaleString("en-US")}</Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table>
          </TableCard.Root>
          <TrendCard points={data.trend} />
        </>
      )}
    </>
  );
}
