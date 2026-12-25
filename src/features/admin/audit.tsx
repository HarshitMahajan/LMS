"use client";

import { useState } from "react";
import { Download01 } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/select-native";
import { PaginationCardDefault } from "@/components/application/pagination/pagination";
import { Table, TableCard } from "@/components/application/table/table";
import { PageHeader } from "@/components/shell/page-header";
import { Empty, ErrorState, Loading, StaleBanner } from "@/components/ui/states";
import type { AuditPage } from "@/domain/contracts";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useQuery } from "@/lib/use-query";
import { actionLabel } from "./labels";

const NONE = { action: "", person: "", from: "", to: "" };

export function Audit() {
  const [filter, setFilter] = useState(NONE);
  const [page, setPage] = useState(1);
  const params = new URLSearchParams(Object.entries(filter).filter(([, value]) => value)).toString();
  const { data, error, loading, stale, refetch } = useQuery(`admin-audit:${params}:${page}`, () => api.auditPage(`${params}&page=${page}`));
  // Kept between searches, so the filters stay usable while results load.
  const [choices, setChoices] = useState<Pick<AuditPage, "actions" | "people">>({ actions: [], people: [] });
  if (data && (data.actions.length !== choices.actions.length || data.people.length !== choices.people.length)) {
    setChoices({ actions: data.actions, people: data.people });
  }
  const change = (part: Partial<typeof NONE>) => {
    setFilter((f) => ({ ...f, ...part }));
    setPage(1);
  };

  return (
    <>
      <PageHeader
        title="Audit log"
        description="Who did what, and when. This view is read only."
        actions={<Button color="secondary" iconLeading={Download01} href={api.auditCsvUrl(params)} download>{params ? "Export these results" : "Export CSV"}</Button>}
      />
      <div role="search" aria-label="Filter events" className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <NativeSelect label="Action" value={filter.action} onChange={(e) => change({ action: e.target.value })} options={[{ value: "", label: "All actions" }, ...choices.actions.map((a) => ({ value: a, label: actionLabel(a) }))]} selectClassName="w-full" />
        <NativeSelect label="Person" value={filter.person} onChange={(e) => change({ person: e.target.value })} options={[{ value: "", label: "Everyone" }, ...choices.people.map((p) => ({ value: p.id, label: p.name }))]} selectClassName="w-full" />
        <Input type="date" label="From" value={filter.from} onChange={(from) => change({ from })} />
        <Input type="date" label="To" value={filter.to} onChange={(to) => change({ to })} />
      </div>
      {params && <div><Button color="link-gray" onClick={() => change(NONE)}>Clear filters</Button></div>}
      {loading && <Loading label="Loading the audit log" />}
      {error && !data && <ErrorState error={error} onRetry={refetch} />}
      <p role="status" className="sr-only">{data ? `${data.total} events found` : ""}</p>
      {data && (
        <>
          <StaleBanner show={stale} />
          <TableCard.Root>
            <TableCard.Header title="Events" badge={String(data.total)} />
            <Table aria-label="Audit events" size="sm">
              <Table.Header>
                <Table.Head id="at" label="Time" isRowHeader />
                <Table.Head id="actor" label="Person" />
                <Table.Head id="action" label="Action" />
                <Table.Head id="target" label="Details" />
              </Table.Header>
              <Table.Body renderEmptyState={() => <Empty title={params ? "No matching events" : "No events yet"} description={params ? "Change or clear the filters." : "Actions taken in the workspace appear here."} />}>
                {data.events.map((e) => (
                  <Table.Row key={e.id} id={e.id}>
                    <Table.Cell className="whitespace-nowrap">{formatDateTime(e.at)}</Table.Cell>
                    <Table.Cell className="font-medium text-primary">{e.actor}</Table.Cell>
                    <Table.Cell>{actionLabel(e.action)}</Table.Cell>
                    <Table.Cell className="min-w-56">{e.target}</Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table>
            {data.pages > 1 && <PaginationCardDefault page={data.page} total={data.pages} onPageChange={(next) => setPage(Math.max(1, next))} />}
          </TableCard.Root>
        </>
      )}
    </>
  );
}
