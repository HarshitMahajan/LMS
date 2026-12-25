"use client";

import Link from "next/link";
import { Button } from "@/components/base/buttons/button";
import { Table, TableCard } from "@/components/application/table/table";
import { PageHeader } from "@/components/shell/page-header";
import { Card, CardBody, CardHeader, Stat } from "@/components/ui/card";
import { Empty, ErrorState, Loading, StaleBanner } from "@/components/ui/states";
import { ITEM_POOLS } from "@/domain/enums";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useQuery } from "@/lib/use-query";
import { POOL_LABEL } from "./labels";
import { prerequisiteLevels } from "./levels";
import { CheckList, linkClass } from "./parts";

const skillHref = (id: string) => `/curriculum/skills/${encodeURIComponent(id)}`;

export function Release() {
  const { data, error, loading, stale, refetch } = useQuery("curriculum", api.curriculum);
  if (loading) return <Loading label="Loading the curriculum release" />;
  if (!data) return error ? <ErrorState error={error} onRetry={refetch} /> : null;

  const titles = new Map(data.skills.map((s) => [s.id, s.title]));
  const failed = data.validation.filter((v) => !v.passed).length;
  return (
    <>
      <PageHeader title={data.title} description={`Release ${data.releaseId} · published ${formatDate(data.publishedAt)} · ${data.framework}`} actions={<Button href="/curriculum/draft" color="secondary">Go to the draft</Button>} />
      <StaleBanner show={stale} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Skills" value={data.skills.length} />
        <Stat label="Validation checks passed" value={`${data.validation.length - failed} of ${data.validation.length}`} />
        <Stat label="Failed checks" value={failed} hint={failed ? "Review before pilot use" : "None"} />
      </div>

      <Card>
        <CardHeader title="Validation results" />
        {data.validation.length === 0 ? <Empty title="No validation results" description="This release reported no checks." /> : <CheckList checks={data.validation} />}
      </Card>

      <Card>
        <CardHeader title="Prerequisite path" description="Each step depends only on skills in earlier steps." />
        <CardBody>
          <ol className="flex flex-col gap-5">
            {prerequisiteLevels(data.skills).map((level, i) => (
              <li key={i}>
                <h3 className="text-sm font-semibold text-tertiary">Step {i + 1}</h3>
                <ul className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {level.map((s) => (
                    <li key={s.id} className="rounded-lg px-4 py-3 ring-1 ring-secondary ring-inset">
                      <Link href={skillHref(s.id)} className={`${linkClass} text-sm`}>{s.title}</Link>
                      <p className="mt-1 text-sm text-tertiary">{s.prerequisites.length ? `After: ${s.prerequisites.map((p) => titles.get(p) ?? p).join("; ")}` : "No prerequisite"}</p>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </CardBody>
      </Card>

      <TableCard.Root>
        <TableCard.Header title="Skills and item pools" description="Question counts per pool." />
        <Table aria-label="Skills and item pool counts" size="sm">
          <Table.Header>
            <Table.Head id="title" label="Skill" isRowHeader />
            <Table.Head id="standard" label="Standard" />
            <Table.Head id="grade" label="Grade" />
            {ITEM_POOLS.map((p) => <Table.Head key={p} id={p} label={POOL_LABEL[p]} />)}
          </Table.Header>
          <Table.Body renderEmptyState={() => <Empty title="No skills" description="This release has no skills." />}>
            {data.skills.map((s) => (
              <Table.Row key={s.id} id={s.id}>
                <Table.Cell className="min-w-56">
                  <Link href={skillHref(s.id)} className={linkClass}>{s.title}</Link>
                  <span className="block">{s.strand}</span>
                </Table.Cell>
                <Table.Cell className="whitespace-nowrap">{s.standard}</Table.Cell>
                <Table.Cell>{s.grade}</Table.Cell>
                {ITEM_POOLS.map((p) => <Table.Cell key={p} className="tabular-nums">{s.poolCounts[p] ?? 0}</Table.Cell>)}
              </Table.Row>
            ))}
          </Table.Body>
        </Table>
      </TableCard.Root>
    </>
  );
}
