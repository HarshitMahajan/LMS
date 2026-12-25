"use client";

import { useState } from "react";
import { CheckCircle } from "@untitledui/icons";
import { CheckboxGroup } from "react-aria-components";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { Input } from "@/components/base/input/input";
import { RadioButton, RadioGroup } from "@/components/base/radio-buttons/radio-buttons";
import { NativeSelect } from "@/components/base/select/select-native";
import { TextArea } from "@/components/base/textarea/textarea";
import { PageHeader } from "@/components/shell/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Modal } from "@/components/ui/overlay";
import { Empty, ErrorState, Loading, StaleBanner } from "@/components/ui/states";
import type { AssignResult, ClassDetail } from "@/domain/contracts";
import type { AssignmentType } from "@/domain/enums";
import { formatDate } from "@/lib/format";
import { strandLabel } from "../student/skill-groups";
import { ClassAssignments } from "./open-assignments";
import { classPath, learnerPath, TextLink, useClassDetail } from "./shared";
import { useAssign } from "./use-assign";

export interface AssignPreset { type?: string; skillId?: string; startHere?: boolean; studentIds: string[] }

const today = () => new Date().toLocaleDateString("en-CA");

function Form({ classId, detail, preset, onAssigned }: { classId: string; detail: ClassDetail; preset: AssignPreset; onAssigned: () => void }) {
  const [type, setType] = useState<AssignmentType>(preset.type === "placement" ? "placement" : "skill");
  const [skillId, setSkillId] = useState(preset.skillId ?? "");
  const [picked, setPicked] = useState(preset.studentIds);
  const [dueDate, setDueDate] = useState("");
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [startHere, setStartHere] = useState(Boolean(preset.startHere));
  const [missing, setMissing] = useState<string>();
  const { assign, busy, problem, clear } = useAssign(classId);
  const [done, setDone] = useState<{ result: AssignResult; summary: string; studentIds: string[] }>();

  const skill = detail.skills.find((s) => s.id === skillId);
  const roster = [...detail.roster].sort((a, b) => a.name.localeCompare(b.name));
  const students = roster.filter((r) => picked.includes(r.studentId));
  const studentIds = students.map((s) => s.studentId);
  const override = type === "skill" && startHere;
  const what = type === "placement" ? "Placement check" : (skill?.title ?? "");
  const dueLabel = dueDate ? `Due ${formatDate(`${dueDate}T12:00:00`)}` : "No due date";

  function review() {
    const next = type === "skill" && !skill ? "Choose a skill." : students.length === 0 ? "Choose at least one student."
      : dueDate && dueDate < today() ? "Choose a due date of today or later."
        : override && !reason.trim() ? "Give a reason for starting at this skill." : undefined;
    setMissing(next);
    clear();
    if (!next) setConfirming(true);
  }

  async function submit() {
    const result = await assign({
      type,
      skillId: type === "skill" ? skillId : undefined,
      studentIds,
      dueDate: dueDate || undefined,
      overrideReason: override ? reason.trim() : undefined,
    });
    if (!result) return;
    setDone({ result, summary: `${what} · ${dueLabel}`, studentIds });
    setConfirming(false);
    onAssigned();
  }

  if (done) {
    return (
      <Card>
        <div role="status">
          <Empty
            icon={CheckCircle}
            title={done.result.replayed ? "Assignment already saved" : done.result.assigned === 0 ? "Nothing new was assigned" : "Assignment saved"}
            description={`${done.summary} · ${done.result.assigned} of ${done.studentIds.length} ${done.studentIds.length === 1 ? "student" : "students"}`}
            action={
              <div className="flex flex-wrap justify-center gap-3">
                <Button color="secondary" onClick={() => { setDone(undefined); setPicked([]); setReason(""); setDueDate(""); setStartHere(false); }}>Assign something else</Button>
                <Button href={classPath(classId)}>Back to class</Button>
              </div>
            }
          />
          {done.result.notes && (
            <ul className="flex list-disc flex-col gap-1 border-t border-secondary py-4 pr-4 pl-9 text-sm text-secondary md:pl-11">
              {done.result.notes.map((note) => <li key={note}>{note}</li>)}
            </ul>
          )}
        </div>
        <ul className="flex flex-wrap justify-center gap-x-4 gap-y-2 border-t border-secondary px-4 py-4 text-sm">
          {roster.filter((r) => done.studentIds.includes(r.studentId)).map((r) => (
            <li key={r.studentId}><TextLink href={learnerPath(classId, r.studentId)}>{r.name}</TextLink></li>
          ))}
        </ul>
      </Card>
    );
  }

  return (
    <form className="flex flex-col gap-6" noValidate onSubmit={(e) => { e.preventDefault(); review(); }}>
      <Card>
        <CardHeader title="What to assign" />
        <CardBody className="flex max-w-xl flex-col gap-5">
          <RadioGroup aria-label="Assignment type" value={type} onChange={(v) => setType(v as AssignmentType)}>
            <RadioButton value="skill" label="Skill target" hint="The student works toward this skill, starting at any missing prerequisite." />
            <RadioButton value="placement" label="Placement check" hint="A short check that estimates where to start." />
          </RadioGroup>
          {type === "skill" && (
            <NativeSelect
              label="Skill"
              value={skillId}
              onChange={(e) => setSkillId(e.target.value)}
              options={[
                { value: "", label: "Choose a skill" },
                ...detail.skills.map((s) => ({ value: s.id, label: `${strandLabel(s.strand)}: ${s.title} (grade ${s.grade}, ${s.standard})` })),
              ]}
            />
          )}
          {type === "skill" && (
            <RadioGroup aria-label="Where to start" value={startHere ? "here" : "route"} onChange={(v) => setStartHere(v === "here")}>
              <RadioButton
                value="route"
                label="Check prerequisites first"
                hint="If an earlier skill still needs work, the student does that first and then comes back to this one. The student sees why."
              />
              <RadioButton
                value="here"
                label="Start at this skill"
                hint="Skips the prerequisite steps. Needs a reason. It does not change any score or grant mastery."
              />
            </RadioGroup>
          )}
          {override && (
            <TextArea
              label="Reason for starting here"
              hint="Only staff can read this. Students see that you chose the starting point, not why."
              value={reason}
              onChange={setReason}
              isRequired
              maxLength={300}
              rows={3}
            />
          )}
          <Input type="date" label="Due date (optional)" value={dueDate} onChange={setDueDate} />
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Students"
          description={`${students.length} of ${roster.length} selected`}
          actions={
            <>
              <Button color="secondary" onClick={() => setPicked(roster.map((r) => r.studentId))}>Select all</Button>
              <Button color="secondary" onClick={() => setPicked([])}>Clear</Button>
            </>
          }
        />
        <CardBody>
          <CheckboxGroup aria-label="Students" value={studentIds} onChange={setPicked} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {roster.map((r) => (
              <Checkbox key={r.studentId} value={r.studentId} label={r.name} hint={r.goalTitle ? `Goal: ${r.goalTitle}` : "No goal set"} />
            ))}
          </CheckboxGroup>
        </CardBody>
      </Card>

      {missing && !confirming && <p role="alert" className="text-sm font-medium text-error-primary">{missing}</p>}
      <div className="flex justify-end gap-3">
        <Button color="secondary" href={classPath(classId)}>Cancel</Button>
        <Button type="submit">Review assignment</Button>
      </div>

      <Modal
        isOpen={confirming}
        onOpenChange={(open) => { if (!busy) setConfirming(open); }}
        title="Confirm assignment"
        footer={
          <>
            <Button color="secondary" isDisabled={busy} onClick={() => setConfirming(false)}>Back</Button>
            <Button isLoading={busy} showTextWhileLoading onClick={submit}>{problem ? "Try again" : "Assign"}</Button>
          </>
        }
      >
        <dl className="flex flex-col gap-3 text-sm">
          {([
            ["Assignment", what],
            ["Students", students.map((s) => s.name).join(", ")],
            ["Due date", dueDate ? formatDate(`${dueDate}T12:00:00`) : "None"],
            ...(type === "skill" ? [["Start", override ? `At this skill. Staff-only reason: ${reason.trim()}` : "Prerequisites first, if any are open"] as const] : []),
          ] as const).map(([term, value]) => (
            <div key={term}>
              <dt className="font-semibold text-primary">{term}</dt>
              <dd className="mt-0.5 break-words text-secondary">{value}</dd>
            </div>
          ))}
        </dl>
        {problem && <p role="alert" className="mt-4 text-sm font-medium text-error-primary">{problem}</p>}
      </Modal>
    </form>
  );
}

export function AssignView({ classId, preset }: { classId: string; preset: AssignPreset }) {
  const { data, error, stale, refetch } = useClassDetail(classId);
  const [saves, setSaves] = useState(0);
  if (!data) return error ? <ErrorState error={error} onRetry={refetch} /> : <Loading label="Loading class" />;
  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Classes", href: "/teacher" }, { label: data.name, href: classPath(classId) }, { label: "Assign" }]}
        title="Assign work"
        description="Set a placement check or a skill target for selected students."
      />
      <StaleBanner show={stale} />
      {data.roster.length === 0 ? (
        <Card><Empty title="No students to assign" description="Students appear once your school administrator adds them to this class." /></Card>
      ) : (
        <>
          <Form key={JSON.stringify(preset)} classId={classId} detail={data} preset={preset} onAssigned={() => setSaves((n) => n + 1)} />
          <ClassAssignments classId={classId} version={String(saves)} />
        </>
      )}
    </>
  );
}
