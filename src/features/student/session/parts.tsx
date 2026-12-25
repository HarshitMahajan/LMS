"use client";

import { useEffect, useRef, type FC, type ReactNode } from "react";
import { AlertCircle, AlertTriangle, CheckCircle, InfoCircle, WifiOff } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { ProgressBarBase } from "@/components/base/progress-indicators/progress-indicators";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import type { Session } from "@/domain/contracts";
import { cx } from "@/utils/cx";
import { MathText } from "../math-text";
import type { Sender } from "./hooks";

/** A heading that takes focus when it appears, so keyboard and screen reader users land on new content. */
export function FocusHeading({ children, className, id }: { children: ReactNode; className?: string; id?: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <h2 ref={ref} id={id} tabIndex={-1} className={cx("rounded-md outline-brand focus-visible:outline-2 focus-visible:outline-offset-4", className)}>
      {children}
    </h2>
  );
}

const TONE: Record<"info" | "success" | "warning" | "error", { box: string; icon: FC<{ className?: string }> }> = {
  info: { box: "bg-secondary text-secondary", icon: InfoCircle },
  success: { box: "bg-success-primary text-success-primary", icon: CheckCircle },
  warning: { box: "bg-warning-primary text-warning-primary", icon: AlertTriangle },
  error: { box: "bg-error-primary text-error-primary", icon: AlertCircle },
};

export function Notice({ tone = "info", title, children, role, icon }: {
  tone?: keyof typeof TONE; title?: string; children?: ReactNode; role?: "status" | "alert"; icon?: FC<{ className?: string }>;
}) {
  const Icon = icon ?? TONE[tone].icon;
  return (
    <div role={role} className={cx("flex gap-3 rounded-lg px-4 py-3 text-sm", TONE[tone].box)}>
      <Icon className="mt-0.5 size-5 shrink-0" />
      <div className="min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div>{children}</div>}
      </div>
    </div>
  );
}

export function OfflineNotice({ online }: { online: boolean }) {
  if (online) return null;
  return (
    <Notice tone="warning" role="status" icon={WifiOff} title="You're offline">
      Nothing new can be saved until you reconnect. Work already marked as saved is safe. Keep this page open and an answer you just sent
      will be sent again.
    </Notice>
  );
}

/** Pending, failed and out-of-date states for a write. Success is shown by the screen itself. */
export function SendStatus({ sender, pendingLabel, unsentTitle = "Not sent" }: { sender: Sender; pendingLabel: string; unsentTitle?: string }) {
  return (
    <>
      <p role="status" className={sender.pending ? "text-sm text-tertiary" : "sr-only"}>{sender.pending ? pendingLabel : ""}</p>
      {sender.failure && !sender.pending && (
        <Notice tone="error" role="alert" title={unsentTitle}>
          {sender.failure.message}
          {sender.failure.waiting && " Keep this page open. We'll send it again as soon as we can."}
        </Notice>
      )}
      {sender.failure?.waiting && !sender.pending && (
        <div><Button color="secondary" onClick={sender.retry}>Try now</Button></div>
      )}
      {sender.conflict && (
        <Notice tone="warning" role="alert" title="This session changed somewhere else">
          It may be open in another tab or device. We loaded the latest version. Check what is shown, then try again.
        </Notice>
      )}
    </>
  );
}

export function StepProgress({ label, value, total }: { label: string; value: number; total: number }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium text-secondary tabular-nums">{label}</p>
      {/* The text above carries the same information for assistive tech. */}
      <div aria-hidden="true"><ProgressBarBase value={value} max={Math.max(total, 1)} /></div>
    </div>
  );
}

export function WorkedExample({ lesson }: { lesson: NonNullable<Session["lesson"]> }) {
  const { problem, steps, answer } = lesson.workedExample;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-md font-medium text-primary"><MathText text={problem} /></p>
      <ol className="flex list-decimal flex-col gap-2 pl-5 text-md text-secondary">
        {steps.map((step, i) => <li key={i}><MathText text={step} /></li>)}
      </ol>
      <p className="text-md text-primary"><span className="font-semibold">Answer: </span><MathText text={answer} /></p>
    </div>
  );
}

export function LessonCards({ lesson }: { lesson: NonNullable<Session["lesson"]> }) {
  return (
    <>
      <Card>
        <CardHeader title="The idea" />
        <CardBody className="flex flex-col gap-4">
          <p className="text-md text-secondary"><MathText text={lesson.intro} /></p>
          <Notice title="Key idea"><MathText text={lesson.keyIdea} /></Notice>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Worked example" />
        <CardBody><WorkedExample lesson={lesson} /></CardBody>
      </Card>
    </>
  );
}
