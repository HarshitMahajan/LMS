"use client";

import { useState } from "react";
import { SearchLg } from "@untitledui/icons";
import { Table } from "@/components/application/table/table";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/select-native";
import { Card, CardHeader } from "@/components/ui/card";
import { Empty } from "@/components/ui/states";
import type { RosterRow } from "@/domain/contracts";
import { PRESENCE } from "@/domain/enums";
import { formatRelative, PHASE_LABEL, PRESENCE_LABEL } from "@/lib/format";
import { filterRoster, NO_GOAL, type RosterFilters, type RosterSort } from "./roster-logic";
import { learnerPath, PresenceBadge, TextLink } from "./shared";

const DEFAULTS: RosterFilters = { search: "", presence: "all", goal: "all", sort: "attention" };
const COLUMNS = ["Student", "Status", "Phase", "Current skill", "Goal", "Last activity", "Open flags", "Validated skills", "Active min this week"];

export function RosterTable({ classId, rows }: { classId: string; rows: RosterRow[] }) {
  const [filters, setFilters] = useState(DEFAULTS);
  const set = (patch: Partial<RosterFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const visible = filterRoster(rows, filters);
  const goals = [...new Set(rows.flatMap((r) => (r.goalTitle ? [r.goalTitle] : [])))].sort();
  // Keep a selected goal listed even after live data no longer has it.
  if (filters.goal !== "all" && filters.goal !== NO_GOAL && !goals.includes(filters.goal)) goals.push(filters.goal);

  return (
    <Card className="overflow-hidden">
      <CardHeader title="Roster" description={`Showing ${visible.length} of ${rows.length} students`} />
      <div className="grid gap-3 border-b border-secondary px-4 py-4 sm:grid-cols-2 md:px-6 xl:grid-cols-4">
        <Input label="Search by name" icon={SearchLg} value={filters.search} onChange={(search) => set({ search })} />
        <NativeSelect
          label="Status"
          value={filters.presence}
          onChange={(e) => set({ presence: e.target.value as RosterFilters["presence"] })}
          options={[{ value: "all", label: "All statuses" }, ...PRESENCE.map((p) => ({ value: p, label: PRESENCE_LABEL[p] }))]}
        />
        <NativeSelect
          label="Goal"
          value={filters.goal}
          onChange={(e) => set({ goal: e.target.value })}
          options={[{ value: "all", label: "All goals" }, { value: NO_GOAL, label: "No goal set" }, ...goals.map((g) => ({ value: g, label: g }))]}
        />
        <NativeSelect
          label="Sort by"
          value={filters.sort}
          onChange={(e) => set({ sort: e.target.value as RosterSort })}
          options={[{ value: "attention", label: "Needs attention first" }, { value: "name", label: "Name" }, { value: "activity", label: "Latest activity" }]}
        />
      </div>
      {visible.length === 0 ? (
        <Empty title="No students match" description="Change the search or filters." action={<Button color="secondary" onClick={() => setFilters(DEFAULTS)}>Clear filters</Button>} />
      ) : (
        <Table aria-label="Class roster" size="sm">
          <Table.Header>
            {COLUMNS.map((c, i) => <Table.Head key={c} id={c} label={c} isRowHeader={i === 0} />)}
          </Table.Header>
          <Table.Body>
            {visible.map((r) => (
              <Table.Row key={r.studentId} id={r.studentId}>
                <Table.Cell className="whitespace-nowrap"><TextLink href={learnerPath(classId, r.studentId)}>{r.name}</TextLink></Table.Cell>
                <Table.Cell className="whitespace-nowrap"><PresenceBadge presence={r.presence} /></Table.Cell>
                <Table.Cell className="whitespace-nowrap">{r.phase ? PHASE_LABEL[r.phase] : "None"}</Table.Cell>
                <Table.Cell className="min-w-40">{r.skillTitle ?? "None"}</Table.Cell>
                <Table.Cell className="min-w-40">{r.goalTitle ?? "No goal set"}</Table.Cell>
                <Table.Cell className="whitespace-nowrap">{formatRelative(r.lastActivityAt)}</Table.Cell>
                <Table.Cell className="tabular-nums">{r.openFlags}</Table.Cell>
                <Table.Cell className="tabular-nums">{r.validatedCount}</Table.Cell>
                <Table.Cell className="tabular-nums">{r.activeMinutesThisWeek}</Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table>
      )}
    </Card>
  );
}
