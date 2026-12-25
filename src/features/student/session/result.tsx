"use client";

import type { ReactNode } from "react";
import { ArrowRight, CheckCircle, XCircle } from "@untitledui/icons";
import { BadgeWithIcon } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import type { Session } from "@/domain/contracts";
import { formatDateTime } from "@/lib/format";
import { MathText } from "../math-text";
import { FocusHeading } from "./parts";

type Result = NonNullable<Session["result"]>;

const OUTCOME: Record<Result["outcome"], string> = {
  validated: "Skill shown on your own",
  continue_practice: "A bit more practice",
  needs_support: "Practice with support",
  retained: "You remembered it",
  review_due: "Review this skill",
  placed: "Starting point found",
};

export function ResultView({ result, onContinue, status, pending }: { result: Result; onContinue: () => void; status: ReactNode; pending: boolean }) {
  return (
    <>
      <Card>
        <CardBody className="flex flex-col gap-4 md:py-8">
          <p className="text-sm font-semibold text-brand-secondary">{OUTCOME[result.outcome]}</p>
          <FocusHeading className="text-display-xs font-semibold text-primary">{result.headline}</FocusHeading>
          {result.outcome !== "placed" && <p className="text-lg font-semibold text-secondary tabular-nums">{`Score: ${result.score} of ${result.total}`}</p>}
          <p className="max-w-2xl text-md text-tertiary">{result.detail}</p>
          <p className="text-sm text-tertiary">{`Submitted ${formatDateTime(result.submittedAt)}`}</p>
          {status}
          <div className="flex flex-wrap gap-3">
            <Button size="lg" iconTrailing={ArrowRight} isLoading={pending} showTextWhileLoading onClick={onContinue}>Continue to next step</Button>
            <Button size="lg" color="secondary" href="/learn">Take a break</Button>
          </div>
        </CardBody>
      </Card>
      {result.review.length > 0 && (
        <Card>
          <CardHeader title="Look back at each question" />
          <ol className="divide-y divide-secondary">
            {result.review.map((entry, i) => (
              <li key={entry.itemId} className="flex flex-col items-start gap-2 px-4 py-4 md:px-6">
                <BadgeWithIcon type="pill-color" color={entry.correct ? "success" : "warning"} iconLeading={entry.correct ? CheckCircle : XCircle}>
                  {entry.correct ? "Correct" : "Not correct"}
                </BadgeWithIcon>
                <p className="text-md font-medium text-primary">{`${i + 1}. `}<MathText text={entry.prompt} /></p>
                <p className="text-sm text-tertiary">Your answer: <span className="font-semibold text-secondary"><MathText text={entry.yourAnswer || "No answer"} /></span></p>
                <p className="text-sm text-secondary"><MathText text={entry.explanation} /></p>
              </li>
            ))}
          </ol>
        </Card>
      )}
    </>
  );
}
