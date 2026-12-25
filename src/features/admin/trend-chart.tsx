"use client";

import { useState } from "react";
import { ButtonGroup, ButtonGroupItem } from "@/components/base/button-group/button-group";
import { Table } from "@/components/application/table/table";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Empty } from "@/components/ui/states";
import type { AdminOverview } from "@/domain/contracts";

/** Trend dates are calendar days, so format them without a timezone shift. */
const day = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const formatDay = (date: string) => day.format(new Date(date));

type Point = AdminOverview["trend"][number];

function Bars({ title, points, field }: { title: string; points: Point[]; field: "activeStudents" | "validated" }) {
  const highest = Math.max(0, ...points.map((p) => p[field]));
  const first = formatDay(points[0].date);
  const last = formatDay(points[points.length - 1].date);
  return (
    <figure className="min-w-0">
      <figcaption className="text-sm font-semibold text-secondary">{title}</figcaption>
      <p className="text-xs text-tertiary">Highest day: {highest}</p>
      <div role="img" aria-label={`${title}, ${first} to ${last}. Highest day ${highest}. Switch to the table view for each day.`} className="mt-3 flex h-32 items-end gap-px border-b border-primary">
        {points.map((p) => (
          <div key={p.date} title={`${formatDay(p.date)}: ${p[field]}`} className="min-w-0 flex-1 bg-brand-solid" style={{ height: `${(p[field] / Math.max(1, highest)) * 100}%` }} />
        ))}
      </div>
      <div aria-hidden="true" className="mt-1 flex justify-between text-xs text-tertiary">
        <span>{first}</span>
        <span>{last}</span>
      </div>
    </figure>
  );
}

export function TrendCard({ points }: { points: Point[] }) {
  const [view, setView] = useState("chart");
  return (
    <Card>
      <CardHeader
        title="Daily trend"
        description="Students active and skills validated on each day."
        actions={points.length > 0 && (
          <ButtonGroup size="sm" aria-label="Trend view" selectedKeys={[view]} disallowEmptySelection onSelectionChange={(k) => setView(String([...k][0]))}>
            <ButtonGroupItem id="chart">Chart</ButtonGroupItem>
            <ButtonGroupItem id="table">Table</ButtonGroupItem>
          </ButtonGroup>
        )}
      />
      {points.length === 0 ? (
        <Empty title="No activity in this window" description="Choose a longer window, or check back after students have worked." />
      ) : view === "chart" ? (
        <CardBody className="grid gap-8 md:grid-cols-2">
          <Bars title="Active students per day" points={points} field="activeStudents" />
          <Bars title="Skills validated per day" points={points} field="validated" />
        </CardBody>
      ) : (
        <div className="max-h-96 overflow-y-auto">
          <Table aria-label="Daily trend" size="sm">
            <Table.Header>
              <Table.Head id="date" label="Date" isRowHeader />
              <Table.Head id="active" label="Active students" />
              <Table.Head id="validated" label="Skills validated" />
            </Table.Header>
            <Table.Body>
              {points.map((p) => (
                <Table.Row key={p.date} id={p.date}>
                  <Table.Cell>{formatDay(p.date)}</Table.Cell>
                  <Table.Cell>{p.activeStudents}</Table.Cell>
                  <Table.Cell>{p.validated}</Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        </div>
      )}
    </Card>
  );
}
