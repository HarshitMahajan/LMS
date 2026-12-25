"use client";

import { useState, type FormEvent } from "react";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/select-native";
import { TextArea } from "@/components/base/textarea/textarea";
import { Table, TableCard } from "@/components/application/table/table";
import { PageHeader } from "@/components/shell/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Modal } from "@/components/ui/overlay";
import { Empty, ErrorState, Loading, StaleBanner } from "@/components/ui/states";
import { VERIFY_METHODS, dataRequestBody, type DataRequest, type User, type VerifyMethod } from "@/domain/contracts";
import { DATA_REQUEST_TYPES, type DataRequestType } from "@/domain/enums";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useQuery } from "@/lib/use-query";
import { REQUEST_STATUS, REQUEST_TYPE_LABEL, VERIFY_LABEL } from "./labels";
import { Failure, Success, useAction } from "./parts";

const message = (e: unknown) => (e instanceof Error ? e.message : "The request failed.");

function CreateRequest({ students, onCreated }: { students: User[]; onCreated: (r: DataRequest) => Promise<void> }) {
  const [type, setType] = useState<DataRequestType>("access");
  const [studentId, setStudentId] = useState("");
  const [requestedBy, setRequestedBy] = useState("");
  const [invalid, setInvalid] = useState<{ student?: string; by?: string }>({});
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = dataRequestBody.safeParse({ type, studentId, requestedBy: requestedBy.trim() });
    const next = {
      student: studentId ? undefined : "Choose a student.",
      by: requestedBy.trim().length >= 2 ? undefined : "Enter who made the request.",
    };
    setInvalid(next);
    if (next.student || next.by || !parsed.success) return;
    setBusy(true);
    setFailure("");
    try {
      const created = await api.createDataRequest(parsed.data);
      setStudentId("");
      setRequestedBy("");
      await onCreated(created);
    } catch (e) {
      setFailure(message(e));
    }
    setBusy(false);
  }

  return (
    <Card>
      <CardHeader title="Record a request" description="Log it when it arrives, then verify the requester before anything is released or deleted." />
      <CardBody>
        <form onSubmit={submit} noValidate className="grid items-start gap-4 md:grid-cols-3">
          <NativeSelect label="Request type" value={type} onChange={(e) => setType(e.target.value as DataRequestType)} options={DATA_REQUEST_TYPES.map((t) => ({ value: t, label: REQUEST_TYPE_LABEL[t] }))} selectClassName="w-full" />
          <NativeSelect
            label="Student"
            value={studentId}
            onChange={(e) => { setStudentId(e.target.value); setInvalid((v) => ({ ...v, student: undefined })); }}
            aria-invalid={invalid.student ? true : undefined}
            hint={invalid.student}
            options={[{ value: "", label: "Select a student" }, ...students.map((s) => ({ value: s.id, label: s.active ? s.name : `${s.name} (deactivated)` }))]}
            selectClassName="w-full"
            className="[&>span]:text-error-primary"
          />
          <Input label="Requested by" placeholder="Parent or guardian name" value={requestedBy} onChange={(v) => { setRequestedBy(v); setInvalid((x) => ({ ...x, by: undefined })); }} isInvalid={!!invalid.by} hint={invalid.by} validationBehavior="aria" isRequired />
          {failure && <p role="alert" className="text-sm font-medium text-error-primary md:col-span-3">{failure}</p>}
          <div className="md:col-span-3"><Button type="submit" isLoading={busy} showTextWhileLoading>Record request</Button></div>
        </form>
      </CardBody>
    </Card>
  );
}

type Step = "verify" | "complete" | "reject";
const DONE: Record<Step, string> = { verify: "Requester verified for", complete: "Request completed for", reject: "Request rejected for" };

/** Mounted per request and step, so confirmation fields always start empty. */
function StepDialog({ request, step, onClose, onDone }: { request: DataRequest; step: Step; onClose: () => void; onDone: (r: DataRequest, step: Step) => Promise<void> }) {
  const [method, setMethod] = useState<VerifyMethod | "">("");
  const [reason, setReason] = useState("");
  const [typed, setTyped] = useState("");
  const { busy, failure, run } = useAction();
  const deletion = request.type === "deletion";
  const type = REQUEST_TYPE_LABEL[request.type].toLowerCase();
  const ready = step === "verify" ? method !== "" : step === "reject" ? reason.trim().length >= 3 : !deletion || typed.trim() === request.studentName;
  const view = {
    verify: { title: "Verify the requester", action: "Mark verified" },
    reject: { title: `Reject this ${type} request?`, action: "Reject request" },
    complete: deletion ? { title: `Delete data for ${request.studentName}?`, action: "Delete and complete" } : { title: `Complete ${type} request`, action: "Mark completed" },
  }[step];

  const submit = () => run(async () => {
    const done = step === "verify" ? await api.verifyDataRequest(request.id, method as VerifyMethod)
      : step === "reject" ? await api.rejectDataRequest(request.id, reason.trim()) : await api.completeDataRequest(request.id);
    await onDone(done, step);
  });

  return (
    <Modal
      isOpen
      onOpenChange={(open) => !open && !busy && onClose()}
      title={view.title}
      description={`${request.studentName} · requested by ${request.requestedBy}`}
      footer={
        <>
          <Button color="secondary" onClick={onClose} isDisabled={busy}>Cancel</Button>
          <Button color={step === "reject" || (step === "complete" && deletion) ? "primary-destructive" : "primary"} onClick={submit} isDisabled={!ready} isLoading={busy} showTextWhileLoading>{view.action}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {step === "verify" && (
          <>
            <p className="text-sm text-tertiary">Confirm who is asking and that they have the right to ask about this student. This is written to the audit log.</p>
            <NativeSelect label="How did you check?" value={method} onChange={(e) => setMethod(e.target.value as VerifyMethod)} options={[{ value: "", label: "Choose one" }, ...VERIFY_METHODS.map((m) => ({ value: m, label: VERIFY_LABEL[m] }))]} selectClassName="w-full" />
          </>
        )}
        {step === "reject" && <TextArea label="Reason" hint="Kept with this request. Leave out details about the student." rows={3} value={reason} onChange={setReason} maxLength={500} />}
        {step === "complete" && request.type === "access" && <p className="text-sm text-tertiary">Complete this after you have downloaded the records and given them to the requester.</p>}
        {step === "complete" && request.type === "correction" && <p className="text-sm text-tertiary">Complete this after the correction is made, for example with a roster import.</p>}
        {step === "complete" && deletion && (
          <>
            <p className="text-sm font-medium text-error-primary">This removes the student&apos;s learning records, sign-in and identity. It cannot be undone. Safety cases are kept under the safety retention exception.</p>
            <Input label={`Type "${request.studentName}" to confirm`} value={typed} onChange={setTyped} autoComplete="off" />
          </>
        )}
        <Failure>{failure}</Failure>
      </div>
    </Modal>
  );
}

export function DataRequests() {
  const requests = useQuery("admin-data-requests", api.dataRequests);
  const people = useQuery("admin-people", api.people);
  const [target, setTarget] = useState<{ request: DataRequest; step: Step } | null>(null);
  const [receipt, setReceipt] = useState<DataRequest | null>(null);
  const [status, setStatus] = useState("");
  const open = (request: DataRequest, step: Step) => {
    setStatus("");
    setTarget({ request, step });
  };
  const error = requests.error ?? people.error;

  return (
    <>
      <PageHeader title="Data requests" description="Access, correction and deletion requests, with a receipt when completed." />
      {!error && (requests.loading || people.loading) && <Loading label="Loading data requests" />}
      {error && !(requests.data && people.data) && <ErrorState error={error} onRetry={() => { void requests.refetch(); void people.refetch(); }} />}
      <Success>{status}</Success>
      {requests.data && people.data && (
        <>
          <StaleBanner show={requests.stale} />
          <CreateRequest
            students={people.data.filter((u) => u.role === "student")}
            onCreated={async (r) => { setStatus(`Request recorded for ${r.studentName}.`); await requests.refetch(); }}
          />
          <TableCard.Root>
            <TableCard.Header title="Requests" />
            <Table aria-label="Data requests" size="sm">
              <Table.Header>
                <Table.Head id="student" label="Student" isRowHeader />
                <Table.Head id="type" label="Type" />
                <Table.Head id="by" label="Requested by" />
                <Table.Head id="created" label="Recorded" />
                <Table.Head id="status" label="Status" />
                <Table.Head id="action" label="Action" />
              </Table.Header>
              <Table.Body renderEmptyState={() => <Empty title="No data requests" description="Requests you record appear here." />}>
                {requests.data.map((r) => (
                  <Table.Row key={r.id} id={r.id}>
                    <Table.Cell className="font-medium text-primary">{r.studentName}</Table.Cell>
                    <Table.Cell>{REQUEST_TYPE_LABEL[r.type]}</Table.Cell>
                    <Table.Cell>{r.requestedBy}</Table.Cell>
                    <Table.Cell className="whitespace-nowrap">{formatDateTime(r.createdAt)}</Table.Cell>
                    <Table.Cell><Badge size="sm" color={REQUEST_STATUS[r.status].color}>{REQUEST_STATUS[r.status].label}</Badge></Table.Cell>
                    <Table.Cell>
                      {r.status === "received" || r.status === "verified" ? (
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                          {r.status === "received" && <Button color="link-color" aria-label={`Verify ${r.type} request for ${r.studentName}`} onClick={() => open(r, "verify")}>Verify</Button>}
                          {r.status === "verified" && r.type === "access" && <Button color="link-color" href={api.dataRequestExportUrl(r.id)} download aria-label={`Download records for ${r.studentName}`}>Download records</Button>}
                          {r.status === "verified" && <Button color={r.type === "deletion" ? "link-destructive" : "link-color"} aria-label={`${r.type === "deletion" ? "Delete data" : `Complete ${r.type} request`} for ${r.studentName}`} onClick={() => open(r, "complete")}>{r.type === "deletion" ? "Delete data" : "Complete"}</Button>}
                          <Button color="link-gray" aria-label={`Reject ${r.type} request for ${r.studentName}`} onClick={() => open(r, "reject")}>Reject</Button>
                        </div>
                      ) : r.receipt ? (
                        <Button color="link-gray" aria-label={`View ${r.status === "rejected" ? "reason" : "receipt"} for ${r.studentName}`} onClick={() => setReceipt(r)}>{r.status === "rejected" ? "View reason" : "View receipt"}</Button>
                      ) : "None"}
                    </Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table>
          </TableCard.Root>
        </>
      )}
      {target && (
        <StepDialog
          key={`${target.request.id}-${target.step}`}
          request={target.request}
          step={target.step}
          onClose={() => setTarget(null)}
          onDone={async (done, step) => {
            setTarget(null);
            if (step === "complete") setReceipt(done);
            setStatus(`${DONE[step]} ${done.studentName}.`);
            await Promise.all([requests.refetch(), people.refetch()]);
          }}
        />
      )}
      <Modal
        isOpen={receipt !== null}
        onOpenChange={(open) => !open && setReceipt(null)}
        title={receipt?.status === "rejected" ? "Why this was rejected" : "Completion receipt"}
        description={receipt ? `${REQUEST_TYPE_LABEL[receipt.type]} · ${receipt.studentName}` : undefined}
        footer={<Button onClick={() => setReceipt(null)}>Done</Button>}
      >
        <p className="font-mono text-sm break-words whitespace-pre-wrap text-primary">{receipt?.receipt ?? "No receipt was returned."}</p>
        <p className="mt-3 text-sm text-tertiary">{receipt?.status === "rejected" ? "Rejected" : "Completed"} {formatDateTime(receipt?.completedAt)}</p>
      </Modal>
    </>
  );
}
