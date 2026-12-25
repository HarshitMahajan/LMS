"use client";

import { useState } from "react";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { NativeSelect } from "@/components/base/select/select-native";
import { PageHeader } from "@/components/shell/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Empty, ErrorState, Loading, StaleBanner } from "@/components/ui/states";
import type { ReleaseSummary } from "@/domain/authoring";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useQuery } from "@/lib/use-query";
import { ChangeView, CheckList } from "./parts";

const label = (r: ReleaseSummary) => `${r.title} (${formatDateTime(r.publishedAt)})`;

export function History() {
  const { data, error, loading, stale, refetch } = useQuery("releases", api.releaseHistory);
  const [pair, setPair] = useState<{ from: string; to: string } | null>(null);
  if (loading) return <Loading label="Loading the publish history" />;
  if (!data) return error ? <ErrorState error={error} onRetry={refetch} /> : null;
  return (
    <>
      <PageHeader title="Publish history" description="Releases never change after they are published. Every school uses the current one." />
      <StaleBanner show={stale} />
      {data.length > 1 && <Compare releases={data} pair={pair ?? { from: data[0].baseReleaseId ?? data[1].id, to: data[0].id }} onChange={setPair} />}
      <ol className="flex flex-col gap-4">
        {data.map((r) => {
          const failed = r.validation.filter((v) => !v.passed).length;
          return (
            <li key={r.id}>
              <Card>
                <CardHeader
                  title={<span className="flex flex-wrap items-center gap-2">{r.title}{r.current && <Badge size="sm" color="success">Current</Badge>}</span>}
                  description={`${formatDateTime(r.publishedAt)}, ${r.publishedBy}. Release ${r.id}.`}
                  actions={r.baseReleaseId && data.some((x) => x.id === r.baseReleaseId) && (
                    <Button size="sm" color="secondary" onClick={() => { setPair({ from: r.baseReleaseId!, to: r.id }); document.getElementById("compare")?.focus(); }}>Show changes</Button>
                  )}
                />
                <CardBody className="flex flex-col gap-4">
                  {r.note && <p className="text-sm whitespace-pre-line text-secondary">{r.note}</p>}
                  {r.retirements.length > 0 && (
                    <div>
                      <h3 className="text-sm font-semibold text-primary">Retired questions</h3>
                      <ul className="mt-1 space-y-1 text-sm text-secondary">{r.retirements.map((x) => <li key={x.itemId} className="break-words">{x.itemId}, {formatDateTime(x.at)}: {x.reason}</li>)}</ul>
                    </div>
                  )}
                  <details>
                    <summary className="cursor-pointer rounded text-sm font-semibold text-secondary outline-brand focus-visible:outline-2">
                      {failed ? `${failed} of ${r.validation.length} checks failed` : `All ${r.validation.length} checks passed`} at publishing
                    </summary>
                    <div className="mt-3 rounded-lg ring-1 ring-secondary ring-inset"><CheckList checks={r.validation} /></div>
                  </details>
                </CardBody>
              </Card>
            </li>
          );
        })}
      </ol>
    </>
  );
}

function Compare({ releases, pair, onChange }: { releases: ReleaseSummary[]; pair: { from: string; to: string }; onChange: (pair: { from: string; to: string }) => void }) {
  const same = pair.from === pair.to;
  const options = releases.map((r) => ({ value: r.id, label: label(r) }));
  return (
    <section id="compare" tabIndex={-1} aria-label="Compare releases" className="rounded-xl outline-brand focus-visible:outline-2">
      <Card>
        <CardHeader title="Compare releases" />
        <CardBody className="flex flex-col gap-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <NativeSelect label="From" value={pair.from} options={options} onChange={(e) => onChange({ ...pair, from: e.target.value })} selectClassName="w-full" />
            <NativeSelect label="To" value={pair.to} options={options} onChange={(e) => onChange({ ...pair, to: e.target.value })} selectClassName="w-full" />
          </div>
          {same ? <p className="text-sm text-tertiary">Choose two different releases.</p> : <Difference {...pair} />}
        </CardBody>
      </Card>
    </section>
  );
}

function Difference({ from, to }: { from: string; to: string }) {
  const { data, error, loading, refetch } = useQuery(`compare-${from}-${to}`, () => api.compareReleases(from, to));
  if (loading) return <Loading label="Comparing the releases" />;
  if (!data) return error ? <ErrorState error={error} onRetry={refetch} /> : null;
  if (!data.skills.length) return <Empty title="No differences" description="Both releases have the same skills and questions." />;
  return (
    <div className="flex flex-col gap-3">
      <p role="status" className="text-sm text-secondary">{data.skills.length} {data.skills.length === 1 ? "skill differs" : "skills differ"}.</p>
      {data.newMistakes.length > 0 && <p className="text-sm text-secondary">New mistakes: {data.newMistakes.join("; ")}.</p>}
      {data.skills.map((s) => (
        <details key={s.skillId} open={data.skills.length === 1} className="rounded-lg ring-1 ring-secondary ring-inset">
          <summary className="cursor-pointer rounded-lg px-4 py-3 text-sm font-semibold text-primary outline-brand focus-visible:outline-2">
            {s.title}<span className="ml-2 font-normal text-tertiary">{s.items.length} {s.items.length === 1 ? "question" : "questions"}, {s.fields.length} {s.fields.length === 1 ? "detail" : "details"}</span>
          </summary>
          <div className="border-t border-secondary px-4 py-4"><ChangeView change={s} /></div>
        </details>
      ))}
    </div>
  );
}
