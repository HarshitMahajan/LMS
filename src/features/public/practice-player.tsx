"use client";

import { useState, type FormEvent } from "react";
import { CheckCircle, XCircle } from "@untitledui/icons";
import { RadioGroup } from "react-aria-components";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { RadioButton } from "@/components/base/radio-buttons/radio-buttons";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Empty, ErrorState, Loading } from "@/components/ui/states";
import type { PracticeCheck, PracticeSet } from "@/domain/contracts";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/use-query";
import { cx } from "@/utils/cx";
import { parseAnswer } from "./answer";

function Player({ set }: { set: PracticeSet }) {
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState<PracticeCheck | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [firstTries, setFirstTries] = useState<Record<string, boolean>>({});
  const [done, setDone] = useState(false);
  /** After the first interaction, keep keyboard focus in the player as controls are swapped. */
  const [moved, setMoved] = useState(false);
  const item = set.items[index];

  if (!item) return <Card><Empty title="No questions yet" description="This practice set has no public questions." /></Card>;

  function goTo(next: number) {
    setMoved(true);
    setIndex(next);
    setAnswer("");
    setFeedback(null);
    setProblem("");
  }

  async function check(event: FormEvent) {
    event.preventDefault();
    if (feedback) return;
    const parsed = parseAnswer(item.responseType, answer);
    if ("error" in parsed) return setProblem(parsed.error);
    setBusy(true);
    setProblem("");
    try {
      const result = await api.checkPractice(set.slug, item.id, parsed.value);
      setFeedback(result);
      setFirstTries((prev) => (item.id in prev ? prev : { ...prev, [item.id]: result.correct }));
    } catch (e) {
      setProblem(e instanceof Error ? `${e.message} Your answer was not checked. Try again.` : "Your answer was not checked. Try again.");
    }
    setBusy(false);
  }

  if (done) {
    const right = Object.values(firstTries).filter(Boolean).length;
    return (
      <Card>
        <CardHeader title="Practice finished" />
        <CardBody className="flex flex-col items-start gap-4">
          <p role="status" className="text-md text-primary">You answered {right} of {set.items.length} correctly on the first try.</p>
          <p className="text-sm text-tertiary">This is practice, not a validated check. Nothing was saved to a student record.</p>
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => { setFirstTries({}); setDone(false); goTo(0); }}>Practice again</Button>
            <Button color="secondary" href="/practice">Choose another skill</Button>
          </div>
        </CardBody>
      </Card>
    );
  }

  const last = index === set.items.length - 1;
  return (
    <Card>
      <CardHeader title={`Question ${index + 1} of ${set.items.length}`} />
      <CardBody>
        <form onSubmit={check} noValidate className="flex flex-col items-start gap-4">
          {item.responseType === "multiple_choice" ? (
            <RadioGroup key={item.id} value={answer || null} onChange={setAnswer} isReadOnly={!!feedback} aria-labelledby={`prompt-${item.id}`} className="flex flex-col gap-3">
              <p className="text-md font-medium text-primary" id={`prompt-${item.id}`}>{item.prompt}</p>
              {item.choices?.map((c, i) => <RadioButton key={c.id} value={c.id} label={c.label} size="md" autoFocus={moved && i === 0} />)}
            </RadioGroup>
          ) : (
            <>
              <p className="text-md font-medium text-primary" id={`prompt-${item.id}`}>{item.prompt}</p>
              <Input
                key={item.id}
                label="Your answer"
                aria-describedby={`prompt-${item.id}`}
                hint={problem || (item.responseType === "fraction" ? "Write a fraction like 3/4." : "Write a whole number.")}
                value={answer}
                onChange={setAnswer}
                isReadOnly={!!feedback}
                isInvalid={!!problem}
                validationBehavior="aria"
                autoFocus={moved}
                autoComplete="off"
                inputMode={item.responseType === "whole_number" ? "numeric" : "text"}
                className="max-w-xs"
              />
            </>
          )}
          {problem && <p role="alert" className={item.responseType === "multiple_choice" ? "text-sm text-error-primary" : "sr-only"}>{problem}</p>}
          <div role="status" className="w-full">
            {feedback && (
              <div className={cx("flex gap-3 rounded-lg px-4 py-3", feedback.correct ? "bg-success-primary" : "bg-warning-primary")}>
                {feedback.correct ? <CheckCircle aria-hidden="true" className="size-5 shrink-0 text-fg-success-primary" /> : <XCircle aria-hidden="true" className="size-5 shrink-0 text-fg-warning-primary" />}
                <div>
                  <p className="text-sm font-semibold text-primary">{feedback.correct ? "Correct" : "Not yet"}</p>
                  <p className="mt-1 text-sm text-secondary">{feedback.explanation}</p>
                </div>
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-3">
            {!feedback && <Button key="check" type="submit" isLoading={busy} showTextWhileLoading>Check answer</Button>}
            {feedback && <Button key="next" autoFocus onClick={() => (last ? setDone(true) : goTo(index + 1))}>{last ? "See summary" : "Next question"}</Button>}
            {feedback && !feedback.correct && <Button key="retry" color="secondary" onClick={() => goTo(index)}>Try this one again</Button>}
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

/** Loads one anonymous practice set and runs it. State lives only in this component. */
export function PracticePlayer({ slug }: { slug: string }) {
  const { data, error, loading, refetch } = useQuery(`practice-${slug}`, () => api.practiceSet(slug));
  if (loading) return <Loading label="Loading practice questions" />;
  if (!data) return error ? <ErrorState error={error} onRetry={refetch} /> : null;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-md text-secondary">
        <span className="font-semibold">{data.title}</span> · Grade {data.grade} · {data.standard}. {data.objective}
      </p>
      <Player key={data.slug} set={data} />
    </div>
  );
}
