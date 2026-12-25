"use client";

import { useState } from "react";
import { CheckCircle } from "@untitledui/icons";
import { BadgeWithDot } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { TextArea } from "@/components/base/textarea/textarea";
import { Card, CardHeader } from "@/components/ui/card";
import { Slideout } from "@/components/ui/overlay";
import { Empty } from "@/components/ui/states";
import type { Flag } from "@/domain/contracts";
import { api, ApiError } from "@/lib/api";
import { FLAG_LABEL, formatDateTime, formatRelative } from "@/lib/format";
import { sortFlags } from "./roster-logic";
import { assignPath, learnerPath, TextLink } from "./shared";

const STATUS_LABEL: Record<Flag["status"], string> = { open: "Open", acknowledged: "Acknowledged", resolved: "Resolved" };
const actionError = (e: unknown) => (e instanceof ApiError ? e.message : "Could not reach the server. Try again.");

function FlagBadges({ flag }: { flag: Flag }) {
  return (
    <span className="flex flex-wrap items-center gap-2">
      <BadgeWithDot size="sm" color={flag.status === "open" ? "warning" : "gray"}>{FLAG_LABEL[flag.type]}</BadgeWithDot>
      <span className="text-sm text-tertiary">{STATUS_LABEL[flag.status]}</span>
    </span>
  );
}

/** After repeated unsuccessful checks: the prerequisite to revisit, one click from an assignment. */
function Suggestion({ classId, flag }: { classId: string; flag: Flag }) {
  const skill = flag.suggestedSkill;
  if (!skill) return null;
  return (
    <div className="flex flex-col items-start gap-3 rounded-lg p-4 ring-1 ring-secondary ring-inset">
      <div>
        <h3 className="text-sm font-semibold text-primary">Suggested next step</h3>
        <p className="mt-1 text-sm text-secondary">
          {flag.suggestedIsReview
            ? `Review “${skill.title}” (${skill.standard}). ${flag.studentName} validated it earlier, and that record stays.`
            : `Work on the prerequisite “${skill.title}” (${skill.standard}) first. The current goal resumes after it.`}
        </p>
      </div>
      <Button color="secondary" href={assignPath(classId, { studentIds: [flag.studentId], skillId: skill.id, startHere: flag.suggestedIsReview })}>
        {flag.suggestedIsReview ? "Assign this review" : "Assign this prerequisite"}
      </Button>
      <TextLink className="text-sm" href={assignPath(classId, { studentIds: [flag.studentId] })}>Choose different work</TextLink>
    </div>
  );
}

function FlagTimes({ flag }: { flag: Flag }) {
  return (
    <p className="text-sm text-tertiary">
      Opened <time dateTime={flag.openedAt}>{formatDateTime(flag.openedAt)}</time> · Last signal{" "}
      <time dateTime={flag.lastSignalAt}>{formatRelative(flag.lastSignalAt)}</time>
    </p>
  );
}

function FlagDrawer({ classId, flag, showLearnerLink, onClose, onChanged }: {
  classId: string; flag: Flag; showLearnerLink: boolean; onClose: () => void; onChanged: (message: string) => void;
}) {
  const [note, setNote] = useState(flag.note ?? "");
  const [busy, setBusy] = useState<"acknowledge" | "resolve" | null>(null);
  const [error, setError] = useState<string>();

  async function act(action: "acknowledge" | "resolve") {
    setBusy(action);
    setError(undefined);
    try {
      await (action === "acknowledge" ? api.acknowledgeFlag : api.resolveFlag)(flag.id, note.trim() || undefined);
      onChanged(`${FLAG_LABEL[flag.type]} for ${flag.studentName} ${action === "acknowledge" ? "acknowledged" : "resolved"}.`);
      if (action === "resolve") onClose();
    } catch (e) {
      setError(actionError(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Slideout
      isOpen
      onOpenChange={(open) => { if (!open) onClose(); }}
      title={flag.studentName}
      description={flag.title}
      footer={
        <>
          {flag.status === "open" && (
            <Button color="secondary" isLoading={busy === "acknowledge"} isDisabled={busy !== null} showTextWhileLoading onClick={() => act("acknowledge")}>
              Acknowledge
            </Button>
          )}
          <Button isLoading={busy === "resolve"} isDisabled={busy !== null} showTextWhileLoading onClick={() => act("resolve")}>Resolve</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <FlagBadges flag={flag} />
        <div>
          <h3 className="text-sm font-semibold text-primary">Reason</h3>
          <p className="mt-1 text-sm text-secondary">{flag.reason}</p>
        </div>
        {flag.skillTitle && (
          <div>
            <h3 className="text-sm font-semibold text-primary">Skill</h3>
            <p className="mt-1 text-sm text-secondary">{flag.skillTitle}</p>
          </div>
        )}
        <Suggestion classId={classId} flag={flag} />
        <FlagTimes flag={flag} />
        <TextArea label="Note (optional)" hint="What you did or plan to do. Saved when you acknowledge or resolve." value={note} onChange={setNote} maxLength={300} rows={3} />
        {error && <p role="alert" className="text-sm font-medium text-error-primary">{error}</p>}
        <div className="flex flex-col items-start gap-2 text-sm">
          {showLearnerLink && <TextLink href={learnerPath(classId, flag.studentId)}>View learner evidence</TextLink>}
          {!flag.suggestedSkill && <TextLink href={assignPath(classId, { studentIds: [flag.studentId] })}>Assign work to this student</TextLink>}
        </div>
      </div>
    </Slideout>
  );
}

/** Attention queue with its review drawer. Used for the whole class and for a single learner. */
export function FlagQueue({ classId, flags, title, showStudent, onChanged }: {
  classId: string; flags: Flag[]; title: string; showStudent: boolean; onChanged: () => void;
}) {
  const [reviewId, setReviewId] = useState<string>();
  const [busyId, setBusyId] = useState<string>();
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string>();
  const active = sortFlags(flags.filter((f) => f.status !== "resolved"));
  const reviewing = active.find((f) => f.id === reviewId);

  function changed(text: string) {
    setMessage(text);
    onChanged();
  }
  async function acknowledge(flag: Flag) {
    setBusyId(flag.id);
    setError(undefined);
    try {
      await api.acknowledgeFlag(flag.id);
      changed(`${FLAG_LABEL[flag.type]} for ${flag.studentName} acknowledged.`);
    } catch (e) {
      setError(actionError(e));
    } finally {
      setBusyId(undefined);
    }
  }

  return (
    <Card>
      <CardHeader title={title} description={`${active.length} open or acknowledged`} />
      <p role="status" className={message ? "border-b border-secondary px-4 py-3 text-sm font-medium text-success-primary md:px-6" : "sr-only"}>{message}</p>
      {error && <p role="alert" className="border-b border-secondary px-4 py-3 text-sm font-medium text-error-primary md:px-6">{error}</p>}
      {active.length === 0 ? (
        <Empty icon={CheckCircle} title="No open flags" description="Flags appear here when practice errors, inactivity or check results call for a look." />
      ) : (
        <ul className="divide-y divide-secondary">
          {active.map((flag) => (
            <li key={flag.id} className="flex flex-col gap-3 px-4 py-4 md:flex-row md:items-start md:justify-between md:px-6">
              <div className="flex min-w-0 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  {showStudent && <TextLink className="text-sm" href={learnerPath(classId, flag.studentId)}>{flag.studentName}</TextLink>}
                  <FlagBadges flag={flag} />
                </div>
                <p className="text-sm text-primary">{flag.reason}</p>
                {flag.skillTitle && <p className="text-sm text-tertiary">Skill: {flag.skillTitle}</p>}
                {flag.suggestedSkill && <p className="text-sm text-secondary"><span className="font-medium">Suggested next: </span>{flag.suggestedSkill.title}</p>}
                <FlagTimes flag={flag} />
                {flag.note && <p className="text-sm break-words text-secondary">Note: {flag.note}</p>}
              </div>
              <div className="flex shrink-0 gap-3">
                {flag.status === "open" && (
                  <Button color="secondary" isLoading={busyId === flag.id} showTextWhileLoading onClick={() => acknowledge(flag)} aria-label={`Acknowledge flag for ${flag.studentName}: ${FLAG_LABEL[flag.type]}`}>
                    Acknowledge
                  </Button>
                )}
                <Button color="secondary" onClick={() => setReviewId(flag.id)} aria-label={`Review flag for ${flag.studentName}: ${FLAG_LABEL[flag.type]}`}>
                  Review
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {reviewing && (
        <FlagDrawer key={reviewing.id} classId={classId} flag={reviewing} showLearnerLink={showStudent} onClose={() => setReviewId(undefined)} onChanged={changed} />
      )}
    </Card>
  );
}
