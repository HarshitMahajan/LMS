"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/base/buttons/button";
import { Card, CardBody } from "@/components/ui/card";
import type { Session } from "@/domain/contracts";
import { api } from "@/lib/api";
import { useSender } from "./hooks";
import { FocusHeading, Notice, SendStatus, StepProgress } from "./parts";
import { QuestionForm } from "./question-form";

export function Placement({ session, onSession, reload }: { session: Session; onSession: (s: Session) => void; reload: () => Promise<void> }) {
  const sender = useSender(reload);
  const [resumedAt] = useState(() => session.position);
  const [draft, setDraft] = useState<{ itemId: string; value: string }>({ itemId: "", value: "" });
  const item = session.item;
  const done = session.position >= session.total || !item;
  const submitted = useRef(false);

  const { run } = sender;
  const finish = useCallback(async () => {
    const next = await run("submit", () => api.submit(session.id));
    if (next) onSession(next);
  }, [run, session.id, onSession]);

  // Submit once on its own; the button below covers a retry.
  useEffect(() => {
    if (!done || submitted.current) return;
    submitted.current = true;
    void Promise.resolve().then(finish);
  }, [done, finish]);

  if (done) {
    return (
      <Card>
        <CardBody className="flex flex-col items-start gap-4">
          <FocusHeading className="text-xl font-semibold text-primary">All your answers are saved</FocusHeading>
          <p className="text-md text-tertiary">{session.probe ? "Finish to see what comes next." : "Finishing placement shows where you'll start."}</p>
          <SendStatus sender={sender} pendingLabel="Finishing…" unsentTitle="Not finished yet" />
          <Button isLoading={!!sender.pending} showTextWhileLoading onClick={() => void finish()}>{session.probe ? "Finish questions" : "Finish placement"}</Button>
        </CardBody>
      </Card>
    );
  }

  const respond = async (answer: string, unsure?: boolean) => {
    const result = await sender.run(`${item.id}:${unsure ? "unsure" : answer}`, (requestId) =>
      api.respond(session.id, { requestId, itemId: item.id, answer, unsure, revision: session.revision }),
    );
    if (result) onSession(result.session);
  };

  return (
    <>
      <Notice title={session.probe ? "A few quick questions first" : "This is not a test for a grade"}>
        {resumedAt > 0
          ? "Welcome back. Your earlier answers are saved, so you're continuing where you stopped."
          : session.probe
            ? `Up to ${session.total} questions check whether you're ready for this skill or should warm up with an earlier one. If you don't know one, choose “I'm not sure”.`
            : "These questions find where to start. If you don't know one, choose “I'm not sure”. You can stop and come back later."}
      </Notice>
      <StepProgress label={`${session.position} answered. There are ${session.total} at most, and you may finish sooner.`} value={session.position} total={session.total} />
      <QuestionForm
        key={item.id}
        item={item}
        number={session.position + 1}
        total={session.total}
        upTo
        value={draft.itemId === item.id ? draft.value : ""}
        onChange={(value) => setDraft({ itemId: item.id, value })}
        onSubmit={(answer) => void respond(answer)}
        actions={
          <>
            <Button type="submit" isDisabled={!!sender.pending}>Save and continue</Button>
            <Button color="secondary" isDisabled={!!sender.pending} onClick={() => void respond("", true)}>I&apos;m not sure</Button>
          </>
        }
      >
        <SendStatus sender={sender} pendingLabel="Saving your answer…" unsentTitle="This answer is not saved" />
      </QuestionForm>
    </>
  );
}
