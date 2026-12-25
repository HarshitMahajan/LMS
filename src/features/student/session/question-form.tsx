"use client";

import { useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { Input } from "@/components/base/input/input";
import { RadioButton, RadioGroup } from "@/components/base/radio-buttons/radio-buttons";
import { Card, CardBody } from "@/components/ui/card";
import type { StudentItem } from "@/domain/contracts";
import { parseAnswer } from "../answer";
import { MathText } from "../math-text";
import { FocusHeading } from "./parts";

/**
 * One question with its answer control. Give it `key={item.id}` so each new question takes focus.
 * Enter submits for every response type.
 */
export function QuestionForm({ item, number, total, upTo, value, onChange, onSubmit, actions, children }: {
  item: StudentItem;
  number: number;
  total: number;
  /** The total is a cap, not a fixed length. */
  upTo?: boolean;
  value: string;
  onChange: (value: string) => void;
  /** Receives the validated answer in contract format. */
  onSubmit: (answer: string) => void;
  actions: ReactNode;
  /** Feedback and send status, shown above the buttons. */
  children?: ReactNode;
}) {
  const promptId = useId();
  const errorId = useId();
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLDivElement>(null);

  const change = (next: string) => {
    setError(null);
    onChange(next);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = parseAnswer(item.responseType, value);
    if (parsed.ok) onSubmit(parsed.value);
    else {
      setError(parsed.message);
      field.current?.querySelector<HTMLInputElement>("input:checked, input")?.focus();
    }
  };
  const submitOnEnter = (event: KeyboardEvent<HTMLFormElement>) => {
    const target = event.target as HTMLInputElement;
    if (event.key === "Enter" && target.type === "radio") {
      event.preventDefault();
      event.currentTarget.requestSubmit();
    }
  };

  return (
    <Card>
      <CardBody>
        <form noValidate onSubmit={submit} onKeyDown={submitOnEnter} className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <p className="text-sm font-semibold text-brand-secondary">{upTo ? `Question ${number}, up to ${total}` : `Question ${number} of ${total}`}</p>
            <FocusHeading id={promptId} className="text-xl font-semibold text-primary">
              <MathText text={item.prompt} />
            </FocusHeading>
          </div>

          <div ref={field}>
            {item.responseType === "multiple_choice" ? (
              <RadioGroup size="md" value={value} onChange={change} aria-labelledby={promptId} aria-describedby={error ? errorId : undefined} isInvalid={!!error}>
                {(item.choices ?? []).map((choice) => (
                  <RadioButton
                    key={choice.id}
                    value={choice.id}
                    label={<MathText text={choice.label} />}
                    className="items-center rounded-lg p-4 ring-1 ring-secondary ring-inset"
                  />
                ))}
              </RadioGroup>
            ) : (
              <Input
                className="max-w-sm"
                label="Your answer"
                value={value}
                onChange={change}
                isInvalid={!!error}
                aria-describedby={error ? `${promptId} ${errorId}` : promptId}
                autoComplete="off"
                maxLength={40}
                inputMode={item.responseType === "whole_number" ? "numeric" : "text"}
                hint={
                  item.responseType === "fraction"
                    ? "Type a fraction with a slash, such as 3/4. Press Enter to send."
                    : "Type a whole number, such as 12. Press Enter to send."
                }
              />
            )}
          </div>

          {error && <p id={errorId} role="alert" className="text-sm font-medium text-error-primary">{error}</p>}
          {children}
          <div className="flex flex-wrap gap-3">{actions}</div>
        </form>
      </CardBody>
    </Card>
  );
}
