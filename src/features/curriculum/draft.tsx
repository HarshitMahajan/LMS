"use client";

import { useState } from "react";
import Link from "next/link";
import { Table, TableCard } from "@/components/application/table/table";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { InputFile } from "@/components/base/input/input-file";
import { NativeSelect } from "@/components/base/select/select-native";
import { PageHeader } from "@/components/shell/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Modal } from "@/components/ui/overlay";
import { Empty, ErrorState, Loading, StaleBanner } from "@/components/ui/states";
import { MAX_IMPORT_BYTES, startDraftBody, type DraftOverview, type ImportResult } from "@/domain/authoring";
import { CopyButton, Failure, Success, issueFor, useAction } from "@/features/admin/parts";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useQuery } from "@/lib/use-query";
import { CheckList, Field, Notice, StatusBadge, draftSkillHref, linkClass } from "./parts";

type Draft = NonNullable<DraftOverview["draft"]>;
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function DraftScreen() {
  const { data, error, loading, stale, refetch, setData } = useQuery("curriculum-draft", api.curriculumDraft);
  const [done, setDone] = useState("");
  if (loading) return <Loading label="Loading the draft" />;
  if (!data) return error ? <ErrorState error={error} onRetry={refetch} /> : null;
  const shared = { data, setData, refetch, setDone };
  return (
    <>
      <StaleBanner show={stale} />
      {data.draft ? <Open {...shared} draft={data.draft} done={done} /> : (
        <>
          <PageHeader title="Draft" description="Prepare changes to the curriculum before anyone is taught with them." />
          <Success>{done}</Success>
          <Start {...shared} />
        </>
      )}
    </>
  );
}

interface Shared { data: DraftOverview; setData: (data: DraftOverview) => void; refetch: () => Promise<void>; setDone: (message: string) => void }

/** Title and note, for starting a draft and for changing them later. */
function useDetails(initial: { title: string; note: string }) {
  const [body, setBody] = useState(initial);
  const [wrong, setWrong] = useState<{ title?: string; note?: string }>({});
  const check = () => {
    const parsed = startDraftBody.safeParse(body);
    setWrong(parsed.success ? {} : { title: issueFor(parsed.error, "title"), note: issueFor(parsed.error, "note") });
    return parsed.success ? parsed.data : null;
  };
  const fields = (
    <>
      <Field label="Title" value={body.title} error={wrong.title} hint="Becomes the title of the release." onChange={(title) => setBody({ ...body, title })} />
      <Field label="Note" optional rows={3} value={body.note} error={wrong.note} hint="Why this draft exists. Shown in the publish history." onChange={(note) => setBody({ ...body, note })} />
    </>
  );
  return { fields, check };
}

function Start({ data, setData, refetch, setDone }: Shared) {
  const { fields, check } = useDetails({ title: "", note: "" });
  const { busy, failure, run } = useAction();
  async function start() {
    const body = check();
    if (!body) return;
    const worked = await run(async () => { setData(await api.startDraft(body)); setDone("Draft started."); });
    if (!worked) await refetch();
  }
  return (
    <>
      <Reviewers data={data} />
      <Card>
        <CardHeader title="Start a draft" description={`It starts as a copy of "${data.current.title}". Students keep using the published release until you publish.`} />
        <CardBody>
          <form className="flex max-w-xl flex-col gap-5" onSubmit={(e) => { e.preventDefault(); void start(); }}>
            {fields}
            <Failure>{failure}</Failure>
            <div><Button type="submit" isLoading={busy} showTextWhileLoading>Start draft</Button></div>
          </form>
        </CardBody>
      </Card>
    </>
  );
}

const Reviewers = ({ data }: { data: DraftOverview }) => data.otherReviewers > 0 ? null : (
  <Notice title="You need a second curriculum person">
    Every changed skill has to be approved by someone who did not write it, and you are the only one at your school with the curriculum role. Ask your school admin to add another. You can prepare and submit changes in the meantime.
  </Notice>
);

function Open({ data, draft, done, setData, refetch, setDone }: Shared & { draft: Draft; done: string }) {
  const [dialog, setDialog] = useState<"details" | "discard" | "import" | "publish" | null>(null);
  const [show, setShow] = useState("all");
  const { busy, failure, run } = useAction();
  const changed = draft.skills.filter((s) => s.status !== "unchanged");
  const mine = draft.skills.filter((s) => s.canReview);
  const rows = show === "changed" ? changed : show === "review" ? mine : draft.skills;
  const close = (open: boolean) => { if (!open) setDialog(null); };
  const act = async (job: () => Promise<DraftOverview>, message: string) => {
    const worked = await run(async () => { setData(await job()); setDone(message); });
    if (!worked) await refetch();
  };
  return (
    <>
      <PageHeader
        title={draft.title}
        description={`Draft started by ${draft.createdBy} on ${formatDateTime(draft.createdAt)}. ${changed.length ? `${count(changed.length, "skill")} changed.` : "No changes yet."}`}
        actions={<><Button color="secondary" onClick={() => setDialog("details")}>Edit details</Button><Button isDisabled={draft.blockers.length > 0} onClick={() => setDialog("publish")}>Publish</Button></>}
      />
      <Success>{done}</Success>
      <Failure>{failure}</Failure>
      {draft.note && <p className="text-sm whitespace-pre-line text-secondary">{draft.note}</p>}
      <Reviewers data={data} />
      {draft.outdated && (
        <Notice title="A newer release was published" action={<Button size="sm" color="secondary" isLoading={busy} showTextWhileLoading onClick={() => act(() => api.updateDraftBase(draft.revision), "The draft now starts from the current release.")}>Update this draft</Button>}>
          Your version of every changed skill is kept. Skills that also changed in the new release need another review.
        </Notice>
      )}
      <Card>
        <CardHeader title={draft.blockers.length ? "Before you can publish" : "Ready to publish"} />
        <CardBody>
          {draft.blockers.length ? <ul className="list-disc space-y-1 pl-5 text-sm text-secondary">{draft.blockers.map((b) => <li key={b}>{b}</li>)}</ul>
            : <p className="text-sm text-secondary">Every changed skill is approved and every check passes.</p>}
          <p className="mt-3 text-sm text-tertiary">{data.publishing.message}</p>
          {!data.publishing.allowed && <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-secondary"><span>To be added, send the operator your account id.</span><CopyButton text={data.publishing.accountId} label="Copy my account id" /></div>}
        </CardBody>
      </Card>

      <TableCard.Root>
        <TableCard.Header
          title="Skills" badge={`${changed.length} changed`} description="Open a skill to edit, review or preview it."
          contentTrailing={<NativeSelect aria-label="Show skills" value={show} onChange={(e) => setShow(e.target.value)} options={[{ value: "all", label: "All skills" }, { value: "changed", label: `Changed (${changed.length})` }, { value: "review", label: `Waiting for you (${mine.length})` }]} selectClassName="w-full" />}
        />
        <Table aria-label="Skills in this draft" size="sm">
          <Table.Header>
            <Table.Head id="title" label="Skill" isRowHeader />
            <Table.Head id="status" label="Status" />
            <Table.Head id="updated" label="Last change" />
          </Table.Header>
          <Table.Body renderEmptyState={() => <Empty title={show === "review" ? "Nothing is waiting for you" : "No changed skills"} description={show === "review" ? "Skills that other people submit appear here." : "Open a skill and save an edit."} />}>
            {rows.map((s) => (
              <Table.Row key={s.id} id={s.id}>
                <Table.Cell className="min-w-56"><Link href={draftSkillHref(s.id)} className={linkClass}>{s.title}</Link><span className="block">{s.standard}</span>{s.comment && <span className="block text-secondary">Comment: {s.comment}</span>}</Table.Cell>
                <Table.Cell><StatusBadge status={s.status} />{s.status === "approved" && s.reviewedBy && <span className="block">by {s.reviewedBy}</span>}</Table.Cell>
                <Table.Cell className="min-w-40">{s.updatedAt ? <>{formatDateTime(s.updatedAt)}<span className="block">{s.updatedBy ?? "Removed account"}</span></> : "Not changed"}</Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table>
      </TableCard.Root>

      <Card>
        <CardHeader title="Release checks" description="Run on the whole curriculum as it would be published." />
        <CheckList checks={draft.validation} />
      </Card>
      <Card>
        <CardHeader title="Files" description="Work on the draft outside Keystone, or keep a copy. Files hold answer keys, so store them safely. Each export is recorded." />
        <CardBody className="flex flex-wrap gap-3">
          <Button color="secondary" href={api.draftExportUrl("all")} download>Export all skills</Button>
          {changed.length > 0 && <Button color="secondary" href={api.draftExportUrl("changed")} download>Export changed skills</Button>}
          <Button color="secondary" onClick={() => setDialog("import")}>Import a file</Button>
          <Button color="tertiary-destructive" onClick={() => setDialog("discard")}>Discard draft</Button>
        </CardBody>
      </Card>

      {dialog === "details" && <Details draft={draft} onClose={close} onSaved={(next) => { setData(next); setDone("Details saved."); setDialog(null); }} />}
      {dialog === "import" && <Import revision={draft.revision} onClose={close} onImported={async (message) => { setDone(message); setDialog(null); await refetch(); }} refetch={refetch} />}
      {dialog === "publish" && <Publish draft={draft} changed={changed.length} onClose={close} onPublished={async () => { setDone(`"${draft.title}" is published. Every school now uses it for new work.`); setDialog(null); await refetch(); }} refetch={refetch} />}
      {dialog === "discard" && (
        <Modal
          isOpen onOpenChange={close} title="Discard this draft?"
          footer={<><Button color="secondary" onClick={() => setDialog(null)}>Keep the draft</Button><Button color="primary-destructive" onClick={() => { setDialog(null); void act(() => api.discardDraft(draft.revision), "Draft discarded."); }}>Discard draft</Button></>}
        >
          <p className="text-sm text-secondary">{changed.length ? `${count(changed.length, "changed skill")} will be lost for everyone working on this draft.` : "Nothing has changed in it yet."} The published curriculum stays as it is.</p>
        </Modal>
      )}
    </>
  );
}

function Details({ draft, onClose, onSaved }: { draft: Draft; onClose: (open: boolean) => void; onSaved: (data: DraftOverview) => void }) {
  const { fields, check } = useDetails({ title: draft.title, note: draft.note });
  const { busy, failure, run } = useAction();
  const save = () => {
    const body = check();
    if (body) void run(async () => onSaved(await api.updateDraft({ ...body, revision: draft.revision })));
  };
  return (
    <Modal isOpen onOpenChange={onClose} title="Draft details" footer={<><Button color="secondary" onClick={() => onClose(false)}>Cancel</Button><Button isLoading={busy} showTextWhileLoading onClick={save}>Save details</Button></>}>
      <div className="flex flex-col gap-5">{fields}<Failure>{failure}</Failure></div>
    </Modal>
  );
}

function Publish({ draft, changed, onClose, onPublished, refetch }: { draft: Draft; changed: number; onClose: (open: boolean) => void; onPublished: () => Promise<void>; refetch: () => Promise<void> }) {
  const [sure, setSure] = useState(false);
  const { busy, failure, run } = useAction();
  const publish = async () => {
    if (await run(() => api.publishDraft(draft.revision))) await onPublished();
    else await refetch();
  };
  return (
    <Modal isOpen onOpenChange={onClose} title="Publish for every school?" footer={<><Button color="secondary" onClick={() => onClose(false)}>Cancel</Button><Button isLoading={busy} showTextWhileLoading isDisabled={!sure || draft.blockers.length > 0} onClick={publish}>Publish release</Button></>}>
      <div className="flex flex-col gap-4 text-sm text-secondary">
        <p><span className="font-semibold text-primary">{draft.title}</span> changes {count(changed, "skill")}. All {draft.validation.length} release checks pass.</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>All schools on this deployment use it for new lessons, checks and public practice pages.</li>
          <li>Students who are in the middle of something finish with the questions they started with.</li>
          <li>A published release cannot be edited. To correct it, publish another one or retire a question.</li>
        </ul>
        <Checkbox label="I understand this changes the curriculum for every school" isSelected={sure} onChange={setSure} />
        <Failure>{failure}</Failure>
      </div>
    </Modal>
  );
}

function Import({ revision, onClose, onImported, refetch }: { revision: number; onClose: (open: boolean) => void; onImported: (message: string) => Promise<void>; refetch: () => Promise<void> }) {
  const [text, setText] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const [result, setResult] = useState<ImportResult | null>(null);
  const { busy, failure, run, clear } = useAction();
  async function read(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    setResult(null);
    setProblem("");
    setText(null);
    clear();
    if (file.size > MAX_IMPORT_BYTES) return setProblem(`That file is larger than ${MAX_IMPORT_BYTES / 1_000_000} MB.`);
    try {
      setText(await file.text());
    } catch {
      setProblem("The file could not be read.");
    }
  }
  async function send() {
    if (text === null) return setProblem("Choose a file first.");
    const worked = await run(async () => {
      const answer = await api.importDraft(revision, text);
      if (answer.totalProblems) return setResult(answer);
      await onImported(answer.imported.length ? `Imported ${count(answer.imported.length, "changed skill")}. ${answer.unchanged ? `${answer.unchanged} had no changes.` : ""}` : "The file has no changes compared with this draft.");
    });
    if (!worked) await refetch();
  }
  return (
    <Modal isOpen onOpenChange={onClose} title="Import a draft file" description="A JSON file exported from Keystone." footer={<><Button color="secondary" onClick={() => onClose(false)}>Cancel</Button><Button isLoading={busy} showTextWhileLoading onClick={send}>Import</Button></>}>
      <div className="flex flex-col gap-4">
        <InputFile label="Draft file" acceptedFileTypes={[".json", "application/json"]} buttonText="Choose file" onChange={read} isDisabled={busy} hint={problem || "Up to 3 MB. Skills in the file replace the same skills in this draft."} isInvalid={Boolean(problem)} />
        {result && (
          <div role="alert">
            <p className="text-sm font-semibold text-error-primary">Nothing was imported. {count(result.totalProblems, "problem")} in the file:</p>
            <ul className="mt-2 max-h-60 list-disc space-y-1 overflow-y-auto pl-5 text-sm text-secondary">{result.problems.map((p, i) => <li key={i}><span className="font-semibold">{p.where}:</span> {p.message}</li>)}</ul>
            {result.totalProblems > result.problems.length && <p className="mt-2 text-sm text-tertiary">Showing the first {result.problems.length}.</p>}
          </div>
        )}
        <Failure>{failure}</Failure>
      </div>
    </Modal>
  );
}
