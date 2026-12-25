"use client";

import { useState } from "react";
import { CheckboxGroup } from "react-aria-components";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { Input } from "@/components/base/input/input";
import { PageHeader } from "@/components/shell/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Empty, ErrorState, Loading, StaleBanner } from "@/components/ui/states";
import type { AssignResult, Group } from "@/domain/contracts";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/use-query";
import { formatDay } from "../student/dates";
import { assignPath, classPath, learnerPath, TextLink, useClassName } from "./shared";
import { useAssign } from "./use-assign";

function GroupCard({ classId, group }: { classId: string; group: Group }) {
  const [excluded, setExcluded] = useState<string[]>([]);
  const [dueDate, setDueDate] = useState("");
  const [done, setDone] = useState<AssignResult>();
  const { assign, busy, problem } = useAssign(classId);
  const chosen = group.students.map((s) => s.id).filter((id) => !excluded.includes(id));
  async function submit() {
    setDone(await assign({ type: "skill", skillId: group.skill.id, studentIds: chosen, dueDate: dueDate || undefined }));
  }

  return (
    <Card>
      <CardHeader title={group.skill.title} description={`${group.skill.standard} · ${group.students.length} students share this unmet skill`} />
      <CardBody className="flex flex-col gap-4">
        {group.sharedMisconception && (
          <p className="text-sm text-secondary"><span className="font-semibold text-primary">Shared error pattern: </span>{group.sharedMisconception}</p>
        )}
        <p className="text-sm text-secondary"><span className="font-semibold text-primary">Mini lesson: </span>{group.miniLesson}</p>
        <CheckboxGroup
          aria-label={`Students for ${group.skill.title}`}
          value={chosen}
          onChange={(values) => { setExcluded(group.students.map((s) => s.id).filter((id) => !values.includes(id))); setDone(undefined); }}
          className="flex flex-col gap-2"
        >
          {group.students.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-2">
              <Checkbox value={s.id} label={s.name} />
              <TextLink className="text-sm" href={learnerPath(classId, s.id)}>Evidence<span className="sr-only"> for {s.name}</span></TextLink>
            </div>
          ))}
        </CheckboxGroup>
        <Input type="date" label="Due date (optional)" className="max-w-xs" value={dueDate} onChange={(value) => { setDueDate(value); setDone(undefined); }} />
        {/* Always mounted so the result is announced. */}
        <div role="status" className="flex flex-col gap-1 text-sm">
          {done && (
            <p className="font-medium text-success-primary">
              {`Assigned to ${done.assigned} of ${chosen.length} ${chosen.length === 1 ? "student" : "students"}${dueDate ? `, due ${formatDay(dueDate)}` : ""}.`}
            </p>
          )}
          {done?.notes?.map((note) => <p key={note} className="text-secondary">{note}</p>)}
          {chosen.length === 0 && <p className="text-tertiary">Choose at least one student.</p>}
        </div>
        {problem && <p role="alert" className="text-sm font-medium text-error-primary">{problem}</p>}
        <div className="flex flex-wrap items-center justify-end gap-3">
          <Button color="secondary" href={assignPath(classId, { studentIds: chosen, skillId: group.skill.id })} isDisabled={chosen.length === 0 || busy}>More options</Button>
          <Button isLoading={busy} showTextWhileLoading isDisabled={chosen.length === 0 || !!done} onClick={() => void submit()}>
            {done ? "Assigned" : `Assign to ${chosen.length} ${chosen.length === 1 ? "student" : "students"}`}
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}

export function GroupsView({ classId }: { classId: string }) {
  const className = useClassName(classId);
  const { data, error, stale, refetch } = useQuery(`groups:${classId}`, () => api.groups(classId), { intervalMs: 30_000 });
  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Classes", href: "/teacher" }, { label: className, href: classPath(classId) }, { label: "Groups" }]}
        title="Suggested groups"
        description="Students who share an unmet skill. A group needs at least two students. Assigning checks each student's prerequisites first."
      />
      <StaleBanner show={stale && !!data} />
      {!data ? (
        error ? <ErrorState error={error} onRetry={refetch} /> : <Loading label="Loading groups" />
      ) : data.length === 0 ? (
        <Card>
          <Empty
            title="No shared gaps right now"
            description="Groups appear when two or more students have the same unmet skill."
            action={<Button color="secondary" href={classPath(classId)}>Back to class</Button>}
          />
        </Card>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          {data.map((g) => <GroupCard key={g.skill.id} classId={classId} group={g} />)}
        </div>
      )}
    </>
  );
}
