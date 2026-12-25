"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight, Check, Clock, Lock01 } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { Card, CardBody } from "@/components/ui/card";
import { Modal } from "@/components/ui/overlay";
import { Empty } from "@/components/ui/states";
import type { Session, StudentItem } from "@/domain/contracts";
import { wantsBreaks } from "@/domain/rules/accommodations";
import { api } from "@/lib/api";
import { cx } from "@/utils/cx";
import { answerLabel, parseAnswer } from "../answer";
import { MathText } from "../math-text";
import { useSender } from "./hooks";
import { FocusHeading, Notice, SendStatus, StepProgress } from "./parts";
import { QuestionForm } from "./question-form";

/** Independent check and retention check: free navigation, saved answers, review, then one confirmed submit. */
export function Assessment({ session, onSession, reload }: { session: Session; onSession: (s: Session) => void; reload: () => Promise<void> }) {
  const { items, answers } = session;
  const saver = useSender(reload);
  const submitter = useSender(reload);
  const [index, setIndex] = useState(() => {
    const first = items.findIndex((i) => !(i.id in answers));
    return first === -1 ? items.length : first;
  });
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState(false);

  const [breakClosed, setBreakClosed] = useState(false);

  const reviewing = index >= items.length;
  const item = reviewing ? undefined : items[index];
  const answered = items.filter((i) => i.id in answers).length;
  const breakDue = wantsBreaks(session.accommodations ?? []) && !breakClosed && answered === Math.ceil(items.length / 2) && answered < items.length;
  const isDirty = (i: StudentItem) => {
    const draft = drafts[i.id];
    if (draft === undefined) return false;
    const parsed = parseAnswer(i.responseType, draft);
    return (parsed.ok ? parsed.value : draft) !== (answers[i.id] ?? "");
  };
  const unsaved = items.filter(isDirty);

  const go = (next: number) => {
    saver.reset();
    submitter.reset();
    setIndex(next);
  };

  const save = async (target: StudentItem, answer: string) => {
    const result = await saver.run(`${target.id}:${answer}`, (requestId) =>
      api.respond(session.id, { requestId, itemId: target.id, answer, revision: session.revision }),
    );
    if (!result) return;
    onSession(result.session);
    setDrafts((all) => {
      const rest = { ...all };
      delete rest[target.id];
      return rest;
    });
    const saved = result.session.answers;
    const position = items.findIndex((i) => i.id === target.id);
    const after = items.findIndex((i, n) => n > position && !(i.id in saved));
    const any = items.findIndex((i) => !(i.id in saved));
    // Only move on if the student is still on the question that was saved.
    setIndex((current) => (current !== position ? current : after !== -1 ? after : any !== -1 ? any : items.length));
  };

  const submit = async () => {
    // Close first: if the server can't be reached, the page itself says the check has not been submitted.
    setConfirming(false);
    const next = await submitter.run("submit", () => api.submit(session.id));
    if (next) onSession(next);
  };

  if (items.length === 0) {
    return <Card><Empty title="No questions are available" description="Tell your teacher. Nothing has been scored." action={<Button href="/learn">Go to Today</Button>} /></Card>;
  }

  return (
    <>
      <Notice icon={Lock01} title={session.phase === "retention" ? "Retention check: no hints" : "Independent check: no hints"}>
        Work on your own. There are no hints or tutor messages, and nothing is marked right or wrong until you submit.
        {session.phase === "retention" && " This looks at a skill you showed earlier."} There is no time limit, and you can leave and come back
        to your saved answers.
      </Notice>
      {breakDue && (
        <Notice icon={Clock} role="status" title="You're halfway. Take a break if you like">
          <p>Your saved answers will be here when you come back.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Button color="secondary" href="/learn">Take a break</Button>
            <Button color="secondary" onClick={() => setBreakClosed(true)}>Keep going</Button>
          </div>
        </Notice>
      )}
      <StepProgress label={`${answered} of ${items.length} answers saved`} value={answered} total={items.length} />

      <nav aria-label="Questions">
        <ul className="flex flex-wrap gap-2">
          {items.map((entry, i) => {
            const saved = entry.id in answers && !isDirty(entry);
            const state = isDirty(entry) ? "change not saved" : saved ? "saved" : "not answered";
            return (
              <li key={entry.id}>
                <Button
                  color={i === index ? "primary" : "secondary"}
                  size="sm"
                  aria-current={i === index ? "step" : undefined}
                  aria-label={`Question ${i + 1}, ${state}`}
                  iconTrailing={saved ? Check : undefined}
                  onClick={() => go(i)}
                  className={cx("min-w-11 tabular-nums", isDirty(entry) && "underline underline-offset-4")}
                >
                  {i + 1}
                </Button>
              </li>
            );
          })}
          <li>
            <Button color={reviewing ? "primary" : "secondary"} aria-current={reviewing ? "step" : undefined} onClick={() => go(items.length)}>
              Review
            </Button>
          </li>
        </ul>
        <p className="mt-2 text-sm text-tertiary">A check mark means saved. An underlined number has a change that isn&apos;t saved.</p>
      </nav>

      {item ? (
        <QuestionForm
          key={item.id}
          item={item}
          number={index + 1}
          total={items.length}
          value={drafts[item.id] ?? answers[item.id] ?? ""}
          onChange={(value) => setDrafts((all) => ({ ...all, [item.id]: value }))}
          onSubmit={(answer) => {
            if (answers[item.id] === answer) go(index + 1);
            else void save(item, answer);
          }}
          actions={
            <>
              <Button type="submit" isLoading={!!saver.pending} showTextWhileLoading>
                {item.id in answers && !isDirty(item) ? "Next" : "Save answer"}
              </Button>
              <Button color="secondary" iconLeading={ArrowLeft} isDisabled={index === 0} onClick={() => go(index - 1)}>Previous</Button>
              <Button color="tertiary" iconTrailing={ArrowRight} onClick={() => go(index + 1)}>
                {index === items.length - 1 ? "Go to review" : "Skip for now"}
              </Button>
            </>
          }
        >
          {item.id in answers && !isDirty(item) && <p className="text-sm font-medium text-secondary">Saved. You can still change it before you submit.</p>}
          <SendStatus sender={saver} pendingLabel="Saving your answer…" unsentTitle="This answer is not saved" />
        </QuestionForm>
      ) : (
        <Card>
          <CardBody className="flex flex-col gap-5">
            <FocusHeading className="text-xl font-semibold text-primary">Review your answers</FocusHeading>
            <ol className="divide-y divide-secondary">
              {items.map((entry, i) => (
                <li key={entry.id} className="flex flex-wrap items-start justify-between gap-3 py-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-primary">{`${i + 1}. `}<MathText text={entry.prompt} /></p>
                    <p className="mt-1 text-sm text-tertiary">
                      {entry.id in answers ? <>Saved answer: <span className="font-semibold text-secondary"><MathText text={answerLabel(entry, answers[entry.id])} /></span></> : "Not answered"}
                      {isDirty(entry) && <span className="font-semibold text-warning-primary"> · Change not saved</span>}
                    </p>
                  </div>
                  <Button color="link-color" onClick={() => go(i)} aria-label={`${entry.id in answers ? "Change" : "Answer"} question ${i + 1}`}>
                    {entry.id in answers ? "Change" : "Answer"}
                  </Button>
                </li>
              ))}
            </ol>
            {answered < items.length && <Notice>Answer every question to submit. If you aren&apos;t sure, give your best answer.</Notice>}
            {unsaved.length > 0 && <Notice tone="warning">Save your changes, or they won&apos;t be counted.</Notice>}
            <SendStatus sender={submitter} pendingLabel="Submitting your check…" unsentTitle="Your check has not been submitted" />
            <div className="flex flex-wrap gap-3">
              <Button size="lg" isDisabled={answered < items.length || !!submitter.pending} onClick={() => setConfirming(true)}>Submit check</Button>
              <Button size="lg" color="secondary" href="/learn">Finish later</Button>
            </div>
          </CardBody>
        </Card>
      )}

      <Modal
        isOpen={confirming}
        onOpenChange={setConfirming}
        title="Submit for scoring?"
        description="You can't change your answers after you submit."
        footer={
          <>
            <Button color="secondary" onClick={() => setConfirming(false)}>Keep checking</Button>
            <Button onClick={() => void submit()}>Submit</Button>
          </>
        }
      >
        <p className="text-sm text-secondary">
          {`${answered} of ${items.length} answers are saved.`}
          {unsaved.length > 0 && " Unsaved changes will not be counted."}
        </p>
      </Modal>
    </>
  );
}
