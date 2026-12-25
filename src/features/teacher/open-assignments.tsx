"use client";

import { useState } from "react";
import { CheckboxGroup } from "react-aria-components";
import { BadgeWithDot } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { Input } from "@/components/base/input/input";
import { Card, CardHeader } from "@/components/ui/card";
import { Modal } from "@/components/ui/overlay";
import { Empty, ErrorState } from "@/components/ui/states";
import type { AssignmentRow } from "@/domain/contracts";
import { api, ApiError } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useQuery } from "@/lib/use-query";
import { formatDay } from "../student/dates";
import { batchAssignments, type AssignmentBatch } from "./assignment-batches";
import { learnerPath, TextLink } from "./shared";

type Action = "due_date" | "cancel";
const people = (n: number) => `${n} ${n === 1 ? "student" : "students"}`;

function ChangeDialog({ classId, batch, action, onClose, onDone }: {
  classId: string; batch: AssignmentBatch; action: Action; onClose: () => void; onDone: (message: string) => void;
}) {
  const [picked, setPicked] = useState(() => batch.rows.map((r) => r.id));
  const [dueDate, setDueDate] = useState(batch.dueDate ?? "");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const cancelling = action === "cancel";

  async function save() {
    if (!picked.length) return setProblem("Choose at least one student.");
    setBusy(true);
    setProblem(undefined);
    try {
      const { changed } = await api.changeAssignments(classId, { assignmentIds: picked, action, ...(cancelling ? {} : { dueDate: dueDate || null }) });
      onDone(cancelling ? `${batch.title} cancelled for ${people(changed)}.` : `Due date ${dueDate ? `set to ${formatDay(dueDate)}` : "removed"} for ${people(changed)}.`);
    } catch (e) {
      setProblem(e instanceof ApiError ? e.message : "Could not reach the server. Try again.");
      setBusy(false);
    }
  }

  return (
    <Modal
      isOpen
      onOpenChange={(open) => { if (!open && !busy) onClose(); }}
      title={cancelling ? "Cancel this assignment?" : "Change due date"}
      description={batch.title}
      footer={
        <>
          <Button color="secondary" isDisabled={busy} onClick={onClose}>{cancelling ? "Keep assignment" : "Back"}</Button>
          <Button color={cancelling ? "primary-destructive" : "primary"} isLoading={busy} showTextWhileLoading onClick={() => void save()}>
            {cancelling ? "Cancel assignment" : "Save due date"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {cancelling ? (
          <p className="text-sm text-secondary">
            Unfinished lessons for this assignment close. Finished work, scores and validated skills stay on the record. A check already in progress can
            still be submitted.
          </p>
        ) : (
          <Input type="date" label="Due date" hint="Leave empty for no due date." value={dueDate} onChange={setDueDate} />
        )}
        {batch.rows.length > 1 && (
          <CheckboxGroup aria-label="Students" value={picked} onChange={setPicked} className="grid gap-3 sm:grid-cols-2">
            {batch.rows.map((r) => <Checkbox key={r.id} value={r.id} label={r.studentName} />)}
          </CheckboxGroup>
        )}
        {problem && <p role="alert" className="text-sm font-medium text-error-primary">{problem}</p>}
      </div>
    </Modal>
  );
}

/** Work that is assigned and not finished, with a way to move its due date or cancel it. */
export function OpenAssignmentsCard({ classId, rows, showStudents, onChanged }: {
  classId: string; rows: AssignmentRow[]; showStudents: boolean; onChanged: () => void;
}) {
  const [open, setOpen] = useState<{ key: string; action: Action }>();
  const [message, setMessage] = useState("");
  const batches = batchAssignments(rows);
  const active = open && batches.find((b) => b.key === open.key);

  return (
    <Card>
      <CardHeader title="Open assignments" description="Assigned and not finished yet." />
      <p role="status" className={message ? "border-b border-secondary px-4 py-3 text-sm font-medium text-success-primary md:px-6" : "sr-only"}>{message}</p>
      {batches.length === 0 ? (
        <Empty title="No open assignments" description="Work you assign is listed here until it is finished." />
      ) : (
        <ul className="divide-y divide-secondary">
          {batches.map((b) => {
            const reasons = [...new Set(b.rows.flatMap((r) => r.overrideReason ?? []))];
            return (
              <li key={b.key} className="flex flex-col gap-3 px-4 py-4 text-sm md:flex-row md:items-start md:justify-between md:px-6">
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="font-semibold text-primary">{b.title}</p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-tertiary">
                    <span>{b.dueDate ? `Due ${formatDay(b.dueDate)}` : "No due date"}</span>
                    {b.overdue && <BadgeWithDot size="sm" color="warning">Overdue</BadgeWithDot>}
                    <span>{`Assigned ${formatDate(b.createdAt)}`}</span>
                  </div>
                  {showStudents && (
                    <ul className="flex flex-wrap gap-x-3 gap-y-1" aria-label={`Students assigned ${b.title}`}>
                      {b.rows.map((r) => <li key={r.id}><TextLink href={learnerPath(classId, r.studentId)}>{r.studentName}</TextLink></li>)}
                    </ul>
                  )}
                  {reasons.map((reason) => (
                    <p key={reason} className="break-words text-secondary"><span className="font-medium">Starts at this skill. Staff-only reason: </span>{reason}</p>
                  ))}
                </div>
                <div className="flex shrink-0 flex-wrap gap-3">
                  <Button color="secondary" onClick={() => setOpen({ key: b.key, action: "due_date" })}>Change due date<span className="sr-only"> for {b.title}</span></Button>
                  <Button color="secondary" onClick={() => setOpen({ key: b.key, action: "cancel" })}>Cancel<span className="sr-only"> {b.title}</span></Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {open && active && (
        <ChangeDialog
          key={`${open.key}:${open.action}`}
          classId={classId}
          batch={active}
          action={open.action}
          onClose={() => setOpen(undefined)}
          onDone={(text) => { setOpen(undefined); setMessage(text); onChanged(); }}
        />
      )}
    </Card>
  );
}

export function ClassAssignments({ classId, version }: { classId: string; version: string }) {
  const { data, error, refetch } = useQuery(`assignments:${classId}:${version}`, () => api.assignments(classId));
  if (!data) return error ? <Card><ErrorState error={error} onRetry={refetch} /></Card> : null;
  return <OpenAssignmentsCard classId={classId} rows={data} showStudents onChanged={() => void refetch()} />;
}
