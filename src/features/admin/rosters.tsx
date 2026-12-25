"use client";

import { useState } from "react";
import { Download01 } from "@untitledui/icons";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { InputFile } from "@/components/base/input/input-file";
import { NativeSelect } from "@/components/base/select/select-native";
import { TextArea } from "@/components/base/textarea/textarea";
import { Table, TableCard } from "@/components/application/table/table";
import { PageHeader } from "@/components/shell/page-header";
import { Card, CardBody, CardHeader, Stat } from "@/components/ui/card";
import { Modal } from "@/components/ui/overlay";
import { Empty, ErrorState, Loading } from "@/components/ui/states";
import { rosterPreviewBody, type AdminOverview, type RosterCommit, type RosterPreview } from "@/domain/contracts";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/use-query";

const HEADER = "external_id,name,grade,status";
const TEMPLATE_URL = `data:text/csv;charset=utf-8,${encodeURIComponent(`${HEADER}\r\n`)}`;
const MAX = rosterPreviewBody.shape.csv.maxLength ?? 200_000;
const ACTIONS = {
  create: { label: "Create", color: "success" },
  update: { label: "Update", color: "blue" },
  unchanged: { label: "No change", color: "gray" },
  deactivate: { label: "Deactivate", color: "warning" },
  error: { label: "Error", color: "error" },
} as const;

const message = (e: unknown) => (e instanceof Error ? e.message : "The request failed.");

function Importer({ classes }: { classes: AdminOverview["classes"] }) {
  const [classId, setClassId] = useState(classes[0].id);
  const [csv, setCsv] = useState("");
  const [preview, setPreview] = useState<RosterPreview | null>(null);
  const [result, setResult] = useState<RosterCommit | null>(null);
  const [problem, setProblem] = useState("");
  const [commitError, setCommitError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const className = classes.find((c) => c.id === (preview?.classId ?? classId))?.name ?? "the class";

  /** Any change to the input makes an existing preview out of date. */
  function invalidate() {
    setPreview(null);
    setProblem("");
    setCommitError("");
  }
  function edit(next: string) {
    setCsv(next);
    invalidate();
  }

  async function readFile(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    if (file.size > MAX) return setProblem("That file is too large. The limit is 200,000 characters.");
    try {
      edit(await file.text());
    } catch {
      setProblem("The file could not be read.");
    }
  }

  async function runPreview() {
    if (!csv.trim()) return setProblem("Choose a CSV file or paste CSV text first.");
    if (csv.length > MAX) return setProblem("The CSV is too long. The limit is 200,000 characters.");
    setBusy(true);
    invalidate();
    try {
      setPreview(await api.rosterPreview(classId, csv));
    } catch (e) {
      setProblem(message(e));
    }
    setBusy(false);
  }

  async function commit() {
    if (!preview) return;
    setBusy(true);
    setCommitError("");
    try {
      // The same importId is re-sent on retry, so a lost response cannot create duplicates.
      setResult(await api.rosterCommit(preview.importId));
    } catch (e) {
      setCommitError(message(e));
    }
    setBusy(false);
    setConfirming(false);
  }

  if (result) {
    return (
      <Card>
        <CardHeader title="Import completed" />
        <CardBody className="flex flex-col items-start gap-4">
          <p role="status" className="text-md text-primary">{className}: {result.created} created, {result.updated} updated, {result.deactivated} deactivated.</p>
          {result.replayed && <p className="text-sm text-tertiary">This import had already been applied. Nothing was applied twice.</p>}
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => { setResult(null); edit(""); }}>Import another file</Button>
            <Button color="secondary" href="/admin/classes">Print sign-in cards</Button>
            <Button color="secondary" href="/admin/people">View people</Button>
          </div>
        </CardBody>
      </Card>
    );
  }

  const summary = preview?.summary;
  const changes = summary ? summary.create + summary.update + summary.deactivate : 0;
  return (
    <>
      <Card>
        <CardHeader
          title="1. Add the file"
          description={`Columns: ${HEADER}. Status is active or inactive.`}
          actions={<Button color="secondary" href={TEMPLATE_URL} download="roster-template.csv" iconLeading={Download01}>Download template</Button>}
        />
        <CardBody className="flex flex-col items-start gap-5">
          <NativeSelect label="Class" value={classId} onChange={(e) => { setClassId(e.target.value); invalidate(); }} disabled={busy} options={classes.map((c) => ({ value: c.id, label: `${c.name} (${c.teacher})` }))} className="max-w-md" selectClassName="w-full" />
          <InputFile label="CSV file" hint="Or paste the rows below." acceptedFileTypes={[".csv", "text/csv"]} onChange={readFile} buttonText="Choose file" isDisabled={busy} className="max-w-md" />
          <TextArea label="CSV text" rows={8} value={csv} onChange={edit} isDisabled={busy} placeholder={HEADER} textAreaClassName="font-mono text-sm" />
          {problem && <p role="alert" className="text-sm font-medium text-error-primary">{problem}</p>}
          <Button onClick={runPreview} isLoading={busy && !preview} isDisabled={busy} showTextWhileLoading>Preview changes</Button>
        </CardBody>
      </Card>

      {preview && summary && (
        <>
          <p role="status" className="text-md font-semibold text-primary">2. Review the preview for {className}. Nothing has changed yet.</p>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <Stat label="Create" value={summary.create} />
            <Stat label="Update" value={summary.update} />
            <Stat label="No change" value={summary.unchanged} />
            <Stat label="Deactivate" value={summary.deactivate} />
            <Stat label="Errors" value={summary.error} />
          </div>
          <TableCard.Root>
            <TableCard.Header title="Rows" description="Line numbers match your file." />
            <Table aria-label="Roster preview rows" size="sm">
              <Table.Header>
                <Table.Head id="line" label="Line" isRowHeader />
                <Table.Head id="externalId" label="External ID" />
                <Table.Head id="name" label="Name" />
                <Table.Head id="grade" label="Grade" />
                <Table.Head id="action" label="Action" />
                <Table.Head id="message" label="Detail" />
              </Table.Header>
              <Table.Body renderEmptyState={() => <Empty title="No rows found" description="The file has no student rows." />}>
                {preview.rows.map((r) => (
                  <Table.Row key={r.line} id={r.line}>
                    <Table.Cell>{r.line}</Table.Cell>
                    <Table.Cell>{r.externalId}</Table.Cell>
                    <Table.Cell className="font-medium text-primary">{r.name}</Table.Cell>
                    <Table.Cell>{r.grade}</Table.Cell>
                    <Table.Cell><Badge size="sm" color={ACTIONS[r.action].color}>{ACTIONS[r.action].label}</Badge></Table.Cell>
                    <Table.Cell className="min-w-48">{r.message}</Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table>
          </TableCard.Root>

          {commitError && (
            <div role="alert" className="flex flex-col items-start gap-3 rounded-lg bg-error-primary px-4 py-3">
              <p className="text-sm font-semibold text-error-primary">Import failed: {commitError}</p>
              <p className="text-sm text-secondary">It is safe to try again. Retrying the same preview will not create duplicates. If the preview has expired, preview the file again.</p>
              <Button color="secondary" onClick={commit} isLoading={busy} showTextWhileLoading>Try again</Button>
            </div>
          )}
          <div className="flex flex-col items-start gap-2">
            <Button onClick={() => setConfirming(true)} isDisabled={busy || summary.error > 0 || changes === 0}>Confirm import</Button>
            {summary.error > 0 && <p className="text-sm text-error-primary">Fix the {summary.error} line(s) with errors and preview again before importing.</p>}
            {summary.error === 0 && changes === 0 && <p className="text-sm text-tertiary">There is nothing to change for this file.</p>}
          </div>
        </>
      )}

      <Modal
        isOpen={confirming}
        onOpenChange={(open) => !busy && setConfirming(open)}
        title="Apply this import?"
        description={className}
        footer={
          <>
            <Button color="secondary" onClick={() => setConfirming(false)} isDisabled={busy}>Cancel</Button>
            <Button onClick={commit} isLoading={busy} showTextWhileLoading>Apply import</Button>
          </>
        }
      >
        {summary && (
          <p className="text-sm text-tertiary">
            {summary.create} to create, {summary.update} to update, {summary.deactivate} to deactivate.
            {summary.deactivate > 0 && " Deactivated students lose access. Their learning history is kept."}
          </p>
        )}
      </Modal>
    </>
  );
}

export function Rosters() {
  const { data, error, loading, refetch } = useQuery("admin-roster-classes", () => api.adminOverview(30));
  return (
    <>
      <PageHeader title="Rosters" description="Preview a CSV before anything changes, then confirm it." />
      {loading && <Loading label="Loading classes" />}
      {error && !data && <ErrorState error={error} onRetry={refetch} />}
      {data && (data.classes.length ? <Importer classes={data.classes} /> : <Card><Empty title="No classes" description="A class is needed before a roster can be imported." action={<Button href="/admin/classes">Create a class</Button>} /></Card>)}
    </>
  );
}
