"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, Lock01 } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import type { RespondResult, Session, StudentItem } from "@/domain/contracts";
import { api } from "@/lib/api";
import { answerLabel } from "../answer";
import { MathText } from "../math-text";
import { speakMath } from "../speak-math";
import { useSender } from "./hooks";
import { FocusHeading, Notice, SendStatus, StepProgress, WorkedExample } from "./parts";
import { QuestionForm } from "./question-form";
import { TutorPanel } from "./tutor-panel";

interface Answered {
  item: StudentItem;
  number: number;
  answer: string;
  feedback: NonNullable<RespondResult["feedback"]>;
}

export function Practice({ session, onSession, reload, onStartCheck, advancePending, advanceStatus }: {
  session: Session;
  onSession: (s: Session) => void;
  reload: () => Promise<void>;
  onStartCheck: () => void;
  advancePending: boolean;
  advanceStatus: ReactNode;
}) {
  const sender = useSender(reload);
  const [last, setLast] = useState<Answered | null>(null);
  const [draft, setDraft] = useState<{ itemId: string; value: string }>({ itemId: "", value: "" });
  const nextRef = useRef<HTMLDivElement>(null);
  const item = session.item;
  const finished = session.position >= session.total || !item;
  /** The answered question is done with: keep it and its feedback on screen until the student moves on. */
  const movedOn = last !== null && (finished || item.id !== last.item.id);

  useEffect(() => {
    if (movedOn) nextRef.current?.querySelector("button")?.focus();
  }, [movedOn]);

  const respond = async (target: StudentItem, answer: string) => {
    const number = Math.min(session.position + 1, session.total);
    const result = await sender.run(`${target.id}:${answer}`, (requestId) =>
      api.respond(session.id, { requestId, itemId: target.id, answer, revision: session.revision }),
    );
    if (!result) return;
    setLast(result.feedback ? { item: target, number, answer, feedback: result.feedback } : null);
    onSession(result.session);
  };

  const feedback = last && (
    <Notice tone={last.feedback.correct ? "success" : "warning"} title={last.feedback.correct ? "Correct" : "Not quite yet"}>
      <MathText text={last.feedback.message} />
    </Notice>
  );

  // Mounted before the first answer and kept through every state, so a screen reader announces each new message.
  const announcer = (
    <p key="announcer" role="status" className="sr-only">
      {last ? `${last.feedback.correct ? "Correct." : "Not quite yet."} ${speakMath(last.feedback.message)}` : ""}
    </p>
  );

  if (movedOn) {
    return (
      <>
        {announcer}
        <Card>
          <CardBody className="flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <p className="text-sm font-semibold text-brand-secondary">{`Question ${last.number} of ${session.total}`}</p>
              <h2 className="text-xl font-semibold text-primary"><MathText text={last.item.prompt} /></h2>
              <p className="text-md text-tertiary">Your answer: <span className="font-semibold text-secondary"><MathText text={answerLabel(last.item, last.answer)} /></span></p>
            </div>
            {feedback}
            <div ref={nextRef}>
              <Button iconTrailing={ArrowRight} onClick={() => setLast(null)}>{finished ? "Continue" : "Next question"}</Button>
            </div>
          </CardBody>
        </Card>
      </>
    );
  }

  if (finished && session.checkAvailable === false) {
    return (
      <Card>
        <CardBody className="flex flex-col gap-5">
          <FocusHeading className="text-xl font-semibold text-primary">Practice complete. Your teacher picks what comes next</FocusHeading>
          <p className="max-w-2xl text-md text-tertiary">
            You&apos;ve already used every check for this skill, so there isn&apos;t a new one to take right now. Your practice is saved. Your teacher can
            see it and will decide the next step with you.
          </p>
          <div><Button size="lg" href="/learn">Finish and go to Today</Button></div>
        </CardBody>
      </Card>
    );
  }

  if (finished) {
    return (
      <Card>
        <CardBody className="flex flex-col gap-5">
          <FocusHeading className="text-xl font-semibold text-primary">Practice complete. Next: your independent check</FocusHeading>
          <Notice icon={Lock01} title="No hints from here">
            The check has new questions that you answer on your own. There are no hints or tutor messages, and answers are marked only after you
            submit. Your answers are saved as you go.
          </Notice>
          {advanceStatus}
          <div>
            <Button size="lg" iconTrailing={ArrowRight} isLoading={advancePending} showTextWhileLoading onClick={onStartCheck}>
              Start independent check
            </Button>
          </div>
        </CardBody>
      </Card>
    );
  }

  return (
    <>
      {announcer}
      <StepProgress label={`${session.position} of ${session.total} practice questions done`} value={session.position} total={session.total} />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="flex min-w-0 flex-col gap-4">
          <QuestionForm
            key={item.id}
            item={item}
            number={session.position + 1}
            total={session.total}
            value={draft.itemId === item.id ? draft.value : ""}
            onChange={(value) => setDraft({ itemId: item.id, value })}
            onSubmit={(answer) => void respond(item, answer)}
            actions={<Button type="submit" isLoading={!!sender.pending} showTextWhileLoading>{last ? "Try again" : "Check answer"}</Button>}
          >
            {feedback}
            <SendStatus sender={sender} pendingLabel="Sending your answer…" unsentTitle="This answer is not saved" />
          </QuestionForm>
          {session.lesson && (
            <Card>
              <details className="group">
                <summary className="cursor-pointer list-none rounded-xl px-4 py-4 text-sm font-semibold text-secondary outline-brand focus-visible:outline-2 md:px-6">
                  <span className="group-open:hidden">Show the lesson&apos;s worked example</span>
                  <span className="hidden group-open:inline">Hide the worked example</span>
                </summary>
                <CardBody className="border-t border-secondary"><WorkedExample lesson={session.lesson} /></CardBody>
              </details>
            </Card>
          )}
        </div>
        {session.tutorAllowed ? (
          <TutorPanel key={item.id} session={session} onSession={onSession} reload={reload} />
        ) : (
          <Card><CardHeader title="Help with this question" description="The tutor isn't available for this question. Ask your teacher if you're stuck." /></Card>
        )}
      </div>
    </>
  );
}
