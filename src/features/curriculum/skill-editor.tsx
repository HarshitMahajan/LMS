"use client";

import { useMemo, useState } from "react";
import { Tab, TabList, TabPanel, Tabs } from "@/components/application/tabs/tabs";
import { Button } from "@/components/base/buttons/button";
import { TextArea } from "@/components/base/textarea/textarea";
import { PageHeader } from "@/components/shell/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Modal } from "@/components/ui/overlay";
import { Empty, ErrorState, Loading, StaleBanner } from "@/components/ui/states";
import { skillContentSchema, type DraftSkillView, type SkillContent } from "@/domain/authoring";
import { CopyButton, Failure, Success, useAction } from "@/features/admin/parts";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useQuery } from "@/lib/use-query";
import { ItemList } from "./item-list";
import { POOL_LABEL } from "./labels";
import { ChangeView, CheckList, Notice, StatusBadge } from "./parts";
import { Preview } from "./preview";
import { SkillForm } from "./skill-form";
import { useUnsaved } from "./use-unsaved";

type TabId = "skill" | "questions" | "review" | "preview";

/** Where a message belongs, in words: "Check question 3, prompt". */
function place(path: PropertyKey[], content: SkillContent) {
  if (path[0] !== "items" || typeof path[1] !== "number") return path[0] === "labels" ? "New mistakes" : "Skill and lesson";
  const item = content.items[path[1]];
  return `${POOL_LABEL[item.pool]} question ${content.items.filter((i) => i.pool === item.pool).indexOf(item) + 1}`;
}

export function SkillEditor({ skillId }: { skillId: string }) {
  const query = useQuery(`draft-skill-${skillId}`, () => api.draftSkill(skillId));
  const { data: view, error, loading, stale } = query;
  if (loading) return <Loading label="Loading the draft skill" />;
  if (!view) {
    if (error?.status === 404) return <Empty title="Not in a draft" description={error.message} action={<Button href="/curriculum/draft">Go to the draft</Button>} />;
    return error ? <ErrorState error={error} onRetry={query.refetch} /> : null;
  }
  return <Editor view={view} stale={stale} onChange={query.setData} refetch={query.refetch} />;
}

function Editor({ view, stale, onChange, refetch }: { view: DraftSkillView; stale: boolean; onChange: (view: DraftSkillView) => void; refetch: () => Promise<void> }) {
  /** Edits on top of the revision they were made from. Null while the page shows what is stored. */
  const [local, setLocal] = useState<{ content: SkillContent; revision: number } | null>(null);
  const [round, setRound] = useState(0);
  const [tab, setTab] = useState<TabId>("skill");
  const [open, setOpen] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [done, setDone] = useState("");
  const saving = useAction();
  const guard = useUnsaved(local !== null);

  const content = local?.content ?? view.content;
  /** A new key rebuilds the forms, whose half-typed rows would otherwise outlive a discard or a colleague's save. */
  const formKey = `${round}-${local?.revision ?? view.revision}`;
  const overtaken = local !== null && local.revision !== view.revision;
  const issues = useMemo(() => (checked ? skillContentSchema.safeParse(content).error?.issues ?? [] : []), [checked, content]);
  const messages = new Map(issues.map((i) => [i.path.join("."), i.message]));
  const errorAt = (path: string) => messages.get(path) ?? (path.endsWith("misconceptions") ? issues.find((i) => i.path.join(".").startsWith(`${path}.`))?.message : undefined);

  const edit = (next: SkillContent) => {
    setLocal({ content: next, revision: local?.revision ?? view.revision });
    setDone("");
  };
  /** Shows what the server holds and rebuilds the forms from it. */
  const settle = (next?: DraftSkillView) => {
    setLocal(null);
    setChecked(false);
    setRound(round + 1);
    saving.clear();
    if (next) onChange(next);
  };
  async function save() {
    setDone("");
    setChecked(true);
    if (!local || !skillContentSchema.safeParse(content).success) return;
    const worked = await saving.run(async () => {
      const next = await api.saveDraftSkill(view.id, local.revision, content);
      settle(next);
      setDone(next.status === "unchanged" ? "Saved. This skill is the same as the published version." : "Saved. Submit it for review when it is ready.");
    });
    // After a refusal the page needs to know whether someone else saved in the meantime.
    if (!worked) await refetch();
  }
  const goTo = (path: PropertyKey[]) => {
    const item = path[0] === "items" && typeof path[1] === "number" ? path[1] : null;
    setTab(item === null && path[0] !== "labels" ? "skill" : "questions");
    setOpen(item);
  };
  const broken = new Set(issues.flatMap((i) => (i.path[0] === "items" && typeof i.path[1] === "number" ? [i.path[1]] : [])));

  return (
    <>
      <PageHeader
        title={content.skill.title || "Untitled skill"}
        description={<span className="flex flex-wrap items-center gap-2"><StatusBadge status={view.status} />{`In "${view.draftTitle}"`}</span>}
        breadcrumbs={[{ label: "Draft", href: "/curriculum/draft" }, { label: view.content.skill.title }]}
      />
      <StaleBanner show={stale} />
      <Success>{done}</Success>
      {overtaken && (
        <Notice tone="error" title="Someone else changed this skill while you were editing" action={<Button size="sm" color="secondary" onClick={() => setDiscarding(true)}>Load the latest version</Button>}>
          <p>Your changes cannot be saved over theirs. Copy anything you still need first.</p>
          <div className="mt-2"><CopyButton text={JSON.stringify(content, null, 2)} label="Copy my version" /></div>
        </Notice>
      )}
      {!overtaken && view.status === "returned" && view.review.comment && <Notice title={`Sent back by ${view.review.reviewedBy ?? "a reviewer"}`}><p className="whitespace-pre-line">{view.review.comment}</p></Notice>}
      {view.status === "editing" && view.review.comment && <Notice title="Note on this skill"><p className="whitespace-pre-line">{view.review.comment}</p></Notice>}
      {view.coauthorWarning && <Notice title="Editing makes you an author">{view.coauthorWarning}</Notice>}
      {local && (view.status === "submitted" || view.status === "approved") && <Notice title={view.status === "approved" ? "Saving ends the approval" : "Saving takes this out of review"}>The skill will need to be submitted again.</Notice>}
      {issues.length > 0 && (
        <Notice tone="error" title={`${issues.length} ${issues.length === 1 ? "thing needs" : "things need"} a fix before saving`}>
          <ul className="flex flex-col items-start gap-1">
            {issues.slice(0, 8).map((issue) => (
              <li key={issue.path.join(".") + issue.message}>
                <button type="button" onClick={() => goTo(issue.path)} className="cursor-pointer rounded text-left underline underline-offset-4 outline-brand focus-visible:outline-2">{`${place(issue.path, content)}: ${issue.message}`}</button>
              </li>
            ))}
            {issues.length > 8 && <li>{`And ${issues.length - 8} more.`}</li>}
          </ul>
        </Notice>
      )}

      <Tabs selectedKey={tab} onSelectionChange={(key) => setTab(key as TabId)} className="gap-6">
        <div className="overflow-x-auto">
          <TabList aria-label="Parts of this skill" type="underline" size="sm">
            <Tab id="skill" label="Skill and lesson" />
            <Tab id="questions" label="Questions" badge={content.items.length} />
            <Tab id="review" label="Changes and review" />
            <Tab id="preview" label="Preview" />
          </TabList>
        </div>
        <TabPanel id="skill"><SkillForm key={formKey} skillId={view.id} skill={content.skill} skills={view.skills} errorAt={(path) => errorAt(`skill.${path}`)} onChange={(skill) => edit({ ...content, skill })} /></TabPanel>
        <TabPanel id="questions"><ItemList key={formKey} content={content} mistakes={view.mistakes} errorAt={errorAt} broken={broken} open={open} setOpen={setOpen} onChange={edit} /></TabPanel>
        <TabPanel id="review"><Review view={view} dirty={local !== null} onChange={(next, message) => { if (local) onChange(next); else settle(next); setDone(message); }} refetch={refetch} /></TabPanel>
        <TabPanel id="preview"><Preview skillId={view.id} revision={view.revision} content={content} mistakes={view.mistakes} dirty={local !== null} /></TabPanel>
      </Tabs>

      {local && (
        <div className="sticky bottom-4 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-primary px-4 py-3 ring-1 ring-primary ring-inset">
          <div><p className="text-sm font-semibold text-primary">Unsaved changes</p><Failure>{saving.failure}</Failure></div>
          <div className="flex gap-3">
            <Button size="sm" color="secondary" isDisabled={saving.busy} onClick={() => setDiscarding(true)}>Discard</Button>
            <Button size="sm" isLoading={saving.busy} showTextWhileLoading isDisabled={overtaken} onClick={save}>Save draft</Button>
          </div>
        </div>
      )}
      {discarding && (
        <Modal
          isOpen onOpenChange={setDiscarding} title="Discard unsaved changes?"
          footer={<><Button color="secondary" onClick={() => setDiscarding(false)}>Keep editing</Button><Button color="primary-destructive" onClick={() => { setDiscarding(false); setOpen(null); settle(); }}>Discard changes</Button></>}
        >
          <p className="text-sm text-secondary">The page goes back to the last saved version of this skill.</p>
        </Modal>
      )}
      {guard}
    </>
  );
}

function Review({ view, dirty, onChange, refetch }: { view: DraftSkillView; dirty: boolean; onChange: (view: DraftSkillView, message: string) => void; refetch: () => Promise<void> }) {
  const { review, status, revision, changes } = view;
  const [comment, setComment] = useState("");
  const [missing, setMissing] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const { busy, failure, run } = useAction();
  const act = async (job: () => Promise<DraftSkillView>, message: string) => {
    const worked = await run(async () => onChange(await job(), message));
    if (worked) setComment("");
    else await refetch();
  };
  const decide = (decision: "approve" | "return") => {
    if (decision === "return" && comment.trim().length < 3) return setMissing(true);
    void act(() => api.reviewDraftSkill(view.id, { revision, decision, comment }), decision === "approve" ? "Approved." : "Sent back with your comment.");
  };
  const failing = view.checks.filter((c) => !c.passed).length;
  return (
    <div className="flex flex-col gap-6">
      {dirty && <Notice title="Your unsaved changes are not included here">Save them first to submit or compare them.</Notice>}
      <Card>
        <CardHeader title="Review" actions={status !== "unchanged" && <Button size="sm" color="tertiary-destructive" isDisabled={busy} onClick={() => setUndoing(true)}>Undo all changes</Button>} />
        <CardBody className="flex flex-col gap-4">
          {status === "unchanged" && <p className="text-sm text-secondary">Nothing has changed in this skill, so there is nothing to review.</p>}
          {status !== "unchanged" && <p className="text-sm text-secondary">Changed by {review.authors.join(" and ")}. Another curriculum person has to approve it before it can be published.</p>}
          {(status === "editing" || status === "returned") && (
            <div><Button isLoading={busy} showTextWhileLoading isDisabled={dirty || failing > 0} onClick={() => act(() => api.submitDraftSkill(view.id, revision), "Submitted for review.")}>Submit for review</Button>
              {failing > 0 && <p className="mt-2 text-sm text-tertiary">Fix the failed checks below first.</p>}</div>
          )}
          {status === "submitted" && <p className="text-sm text-primary">Submitted by {review.submittedBy} on {formatDateTime(review.submittedAt)}.</p>}
          {status === "submitted" && review.blocked && <Notice tone="gray" title="You cannot review this one">{review.blocked}</Notice>}
          {status === "submitted" && review.canReview && (
            <>
              <TextArea
                label="Comment" rows={3} value={comment} onChange={(v) => { setComment(v); setMissing(false); }} isInvalid={missing} validationBehavior="aria" maxLength={1000}
                hint={missing ? "Say what needs to change." : "Needed when you send it back."}
              />
              <div className="flex flex-wrap gap-3">
                <Button isDisabled={busy || dirty} onClick={() => decide("approve")}>Approve</Button>
                <Button color="secondary" isDisabled={busy || dirty} onClick={() => decide("return")}>Send back</Button>
              </div>
            </>
          )}
          {status === "approved" && <p className="text-sm text-primary">Approved by {review.reviewedBy} on {formatDateTime(review.reviewedAt)}.{review.comment ? ` "${review.comment}"` : ""}</p>}
          <Failure>{failure}</Failure>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="What changed" description="Compared with the release this draft started from." />
        <CardBody>{changes ? <ChangeView change={changes} /> : <p className="text-sm text-tertiary">No saved changes.</p>}</CardBody>
      </Card>
      <Card>
        <CardHeader title="Checks for this skill" />
        <CheckList checks={view.checks} />
      </Card>
      {undoing && (
        <Modal
          isOpen onOpenChange={setUndoing} title="Undo all changes to this skill?"
          footer={<><Button color="secondary" onClick={() => setUndoing(false)}>Keep them</Button><Button color="primary-destructive" onClick={() => { setUndoing(false); void act(() => api.undoDraftSkill(view.id, revision), "The skill is back to the published version."); }}>Undo changes</Button></>}
        >
          <p className="text-sm text-secondary">Everything this draft changed in {`"${view.content.skill.title}"`} is removed, for everyone working on it. This cannot be brought back.</p>
        </Modal>
      )}
    </div>
  );
}
