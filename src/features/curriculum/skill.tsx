"use client";

import { useState } from "react";
import { Button } from "@/components/base/buttons/button";
import { NativeSelect } from "@/components/base/select/select-native";
import { Table, TableCard } from "@/components/application/table/table";
import { PageHeader } from "@/components/shell/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Modal } from "@/components/ui/overlay";
import { Empty, ErrorState, Loading, StaleBanner } from "@/components/ui/states";
import type { CurriculumSkill } from "@/domain/contracts";
import { Failure, Success, useAction } from "@/features/admin/parts";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useQuery } from "@/lib/use-query";
import { poolLabel } from "./labels";
import { Field, draftSkillHref } from "./parts";

function answerText(item: CurriculumSkill["items"][number]) {
  const choice = item.choices?.find((c) => c.id === item.answer);
  return choice ? `${choice.label} (choice ${choice.id})` : item.answer;
}

export function SkillDetail({ skillId }: { skillId: string }) {
  const { data, error, loading, stale, refetch } = useQuery(`curriculum-skill-${skillId}`, () => api.curriculumSkill(skillId));
  const release = useQuery("curriculum", api.curriculum);
  const [pool, setPool] = useState("");
  const [retiring, setRetiring] = useState<CurriculumSkill["items"][number] | null>(null);
  const [done, setDone] = useState("");
  if (loading) return <Loading label="Loading the skill" />;
  if (!data) return error ? <ErrorState error={error} onRetry={refetch} /> : null;

  const { skill, lesson, items, retired = [] } = data;
  const mayRetire = release.data?.publishing?.allowed ?? false;
  const titles = new Map(release.data?.skills.map((s) => [s.id, s.title]));
  const pools = [...new Set(items.map((i) => i.pool))];
  const shown = items.filter((i) => !pool || i.pool === pool);
  return (
    <>
      <PageHeader title={skill.title} description={`Grade ${skill.grade} · ${skill.standard} · ${skill.strand}`} breadcrumbs={[{ label: "Curriculum", href: "/curriculum" }, { label: skill.title }]} actions={<Button href={draftSkillHref(skill.id)} color="secondary">Edit in the draft</Button>} />
      <StaleBanner show={stale} />
      <Success>{done}</Success>
      <Card>
        <CardHeader title="Objective" />
        <CardBody>
          <p className="text-md text-primary">{skill.objective}</p>
          <p className="mt-2 text-sm text-tertiary">Prerequisites: {skill.prerequisites.length ? skill.prerequisites.map((p) => titles.get(p) ?? p).join("; ") : "none"}</p>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Lesson" />
        <CardBody className="flex flex-col gap-4">
          <p className="text-md text-secondary">{lesson.intro}</p>
          <div>
            <h3 className="text-sm font-semibold text-primary">Worked example</h3>
            <p className="mt-1 text-md text-secondary">{lesson.workedExample.problem}</p>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-tertiary">{lesson.workedExample.steps.map((s) => <li key={s}>{s}</li>)}</ol>
            <p className="mt-2 text-sm font-semibold text-primary">Answer: {lesson.workedExample.answer}</p>
          </div>
          <p className="rounded-lg bg-secondary px-4 py-3 text-sm text-secondary"><span className="font-semibold">Key idea:</span> {lesson.keyIdea}</p>
        </CardBody>
      </Card>

      <NativeSelect label="Item pool" value={pool} onChange={(e) => setPool(e.target.value)} options={[{ value: "", label: "All pools" }, ...pools.map((p) => ({ value: p, label: poolLabel(p) }))]} className="max-w-xs" selectClassName="w-full" />
      <TableCard.Root>
        <TableCard.Header title="Items and answer keys" badge={`${shown.length} of ${items.length}`} description="Restricted to curriculum staff." />
        <Table aria-label="Items and answer keys" size="sm">
          <Table.Header>
            <Table.Head id="prompt" label="Question" isRowHeader />
            <Table.Head id="pool" label="Pool" />
            <Table.Head id="family" label="Family and band" />
            <Table.Head id="answer" label="Answer key" />
            <Table.Head id="hints" label="Hints" />
            {mayRetire && <Table.Head id="retire" label="Actions" />}
          </Table.Header>
          <Table.Body renderEmptyState={() => <Empty title="No items" description="There are no items in this pool." />}>
            {shown.map((i) => (
              <Table.Row key={i.id} id={i.id}>
                <Table.Cell className="min-w-64 align-top text-primary">{i.prompt}</Table.Cell>
                <Table.Cell className="align-top whitespace-nowrap">{poolLabel(i.pool)}{i.form ? `, form ${i.form}` : ""}</Table.Cell>
                <Table.Cell className="align-top">{i.family}<span className="block">Band {i.band}</span></Table.Cell>
                <Table.Cell className="align-top font-semibold text-primary">{answerText(i)}</Table.Cell>
                <Table.Cell className="min-w-56 align-top">
                  {i.hints.length ? <ol className="list-decimal pl-4">{i.hints.map((h) => <li key={h}>{h}</li>)}</ol> : "None"}
                </Table.Cell>
                {mayRetire && <Table.Cell className="align-top"><Button size="sm" color="link-destructive" onClick={() => setRetiring(i)}>Retire</Button></Table.Cell>}
              </Table.Row>
            ))}
          </Table.Body>
        </Table>
      </TableCard.Root>
      {retired.length > 0 && (
        <Card>
          <CardHeader title="Retired questions" description="New work no longer uses these. Earlier answers keep them." />
          <ul className="divide-y divide-secondary">
            {retired.map((r) => (
              <li key={r.id} className="px-4 py-3 text-sm md:px-6">
                <p className="break-words text-primary">{r.prompt}</p>
                <p className="mt-1 text-tertiary">{poolLabel(r.pool)}, retired {formatDateTime(r.at)}: {r.reason}</p>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {retiring && <Retire item={retiring} onClose={() => setRetiring(null)} onRetired={async (effect) => { setDone(`Question retired. ${effect}`); setRetiring(null); await refetch(); }} />}
    </>
  );
}

function Retire({ item, onClose, onRetired }: { item: CurriculumSkill["items"][number]; onClose: () => void; onRetired: (effect: string) => Promise<void> }) {
  const [reason, setReason] = useState("");
  const [missing, setMissing] = useState(false);
  const { busy, failure, run } = useAction();
  const retire = () => {
    if (reason.trim().length < 5) return setMissing(true);
    void run(async () => onRetired((await api.retireItem(item.id, reason)).effect));
  };
  return (
    <Modal
      isOpen onOpenChange={(open) => { if (!open) onClose(); }} title="Retire this question for every school?"
      footer={<><Button color="secondary" onClick={onClose}>Cancel</Button><Button color="primary-destructive" isLoading={busy} showTextWhileLoading onClick={retire}>Retire question</Button></>}
    >
      <div className="flex flex-col gap-4 text-sm text-secondary">
        <p className="rounded-lg bg-secondary px-3 py-2 break-words text-primary">{item.prompt}</p>
        <p>It is withdrawn at once and cannot be brought back. Students who already have it finish as they started, and past scores stay the same.</p>
        <Field label="Reason" rows={2} value={reason} error={missing ? "Say what is wrong with it, in at least 5 characters." : undefined} hint="Kept in the publish history." onChange={(v) => { setReason(v); setMissing(false); }} />
        <Failure>{failure}</Failure>
      </div>
    </Modal>
  );
}
