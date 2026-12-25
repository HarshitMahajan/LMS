"use client";

import { useState, type FormEvent } from "react";
import { Badge } from "@/components/base/badges/badges";
import { ButtonGroup, ButtonGroupItem } from "@/components/base/button-group/button-group";
import { Button } from "@/components/base/buttons/button";
import { TextArea } from "@/components/base/textarea/textarea";
import { PageHeader } from "@/components/shell/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Modal } from "@/components/ui/overlay";
import { Empty, ErrorState, Loading, StaleBanner } from "@/components/ui/states";
import { safetyAckBody, type SafetyCase, type SafetyCaseFilter, type SafetyStatus } from "@/domain/contracts";
import type { SafetyCategory } from "@/domain/enums";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useQuery } from "@/lib/use-query";

type Alert = SafetyCase["alerts"][number];

const CATEGORY: Record<SafetyCategory, string> = { self_harm: "Self-harm concern", abuse: "Abuse concern", violence: "Violence concern", other: "Other concern" };

const ALERT = {
  queued: ["Waiting to send", "warning"], sent: ["Sent", "success"], failed: ["Failed, will retry", "error"], abandoned: ["Stopped", "gray"],
} as const satisfies Record<Alert["status"], readonly [string, string]>;

function alertDetail(alert: Alert, closed: boolean) {
  if (alert.channel === "in_app") return `Listed here ${formatDateTime(alert.createdAt)}. Nobody was contacted by this entry.`;
  const parts = [`Queued ${formatDateTime(alert.createdAt)}`];
  if (alert.sentAt) parts.push(`sent ${formatDateTime(alert.sentAt)}`);
  parts.push(alert.attempts === 1 ? "1 attempt" : `${alert.attempts} attempts`);
  if (alert.nextAttemptAt && !closed) parts.push(alert.attempts ? `next try ${formatDateTime(alert.nextAttemptAt)}` : "not tried yet");
  return `${parts.join(", ")}.`;
}

function Alerts({ item }: { item: SafetyCase }) {
  return (
    <section aria-label={`Alerts for ${item.studentName}`} className="flex flex-col gap-2">
      <h4 className="text-sm font-medium text-tertiary">Alerts</h4>
      {item.alerts.length === 0 && <p className="text-sm text-primary">No alert has been created for this case yet.</p>}
      <ul className="divide-y divide-secondary rounded-lg ring-1 ring-secondary ring-inset empty:hidden">
        {item.alerts.map((alert) => {
          const [label, color] = alert.channel === "in_app" ? (["In app only", "gray"] as const) : ALERT[alert.status];
          return (
            <li key={alert.id} className="flex flex-col gap-1 px-4 py-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium break-words text-primary">{alert.channel === "in_app" ? "Safety queue" : `Email to ${alert.recipient}`}</span>
                <Badge size="sm" color={color}>{label}</Badge>
              </div>
              <p className="text-tertiary">{alertDetail(alert, !!item.acknowledgedAt)}</p>
              {alert.lastError && <p className="text-tertiary">{alert.lastError}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Says plainly when an alert would reach nobody. */
function DeliveryWarning({ status, failed }: { status: SafetyStatus | undefined; failed: boolean }) {
  const problems = !status ? (failed ? ["Alert settings could not be checked."] : []) : [
    ...(status.emailConfigured ? [] : ["Email is not set up on this deployment, so no alert leaves this page."]),
    ...(status.activeContacts ? [] : ["This school has no active safety contact, so there is nobody to alert."]),
    ...(status.workerRunning ? [] : [status.workerLastRunAt
      ? `The background worker that sends alerts last ran ${formatDateTime(status.workerLastRunAt)}.`
      : "The background worker that sends alerts has not run."]),
  ];
  if (!problems.length) return null;
  return (
    <div role="alert" className="flex flex-col gap-2 rounded-lg bg-error-primary px-4 py-3 text-sm text-error-primary ring-1 ring-error_subtle ring-inset">
      <p className="font-semibold">{status ? "Safety alerts are not reaching anyone by email" : "Alert status unknown"}</p>
      <ul className="list-disc space-y-1 pl-5">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
      <p>Check this queue in person and use the school&apos;s backup contact procedure until this is fixed.</p>
    </div>
  );
}

function CaseCard({ item, onAcknowledge }: { item: SafetyCase; onAcknowledge?: () => void }) {
  return (
    <Card>
      <CardHeader
        title={`${CATEGORY[item.category]}: ${item.studentName}`}
        description={`Opened ${formatDateTime(item.openedAt)}`}
        actions={onAcknowledge && <Button onClick={onAcknowledge} aria-label={`Acknowledge case for ${item.studentName}`}>Acknowledge</Button>}
      />
      <CardBody className="flex flex-col gap-4">
        {item.entries.length < 2 ? (
          <blockquote className="rounded-lg bg-secondary px-4 py-3 text-sm break-words text-secondary">{item.excerpt}</blockquote>
        ) : (
          <section aria-label={`Messages from ${item.studentName}`} className="flex flex-col gap-2">
            <h4 className="text-sm font-medium text-tertiary">{item.entries.length} messages, oldest first</h4>
            <ol tabIndex={0} className="flex max-h-96 flex-col gap-2 overflow-y-auto rounded-lg outline-brand focus-visible:outline-2">
              {item.entries.map((e, i) => (
                <li key={i} className="rounded-lg bg-secondary px-4 py-3 text-sm">
                  <p className="text-tertiary">{`${formatDateTime(e.at)}, ${CATEGORY[e.category].toLowerCase()}`}</p>
                  <blockquote className="mt-1 break-words text-secondary">{e.text}</blockquote>
                </li>
              ))}
            </ol>
          </section>
        )}
        <dl className="grid gap-4 sm:grid-cols-2">
          <div>
            <dt className="text-sm font-medium text-tertiary">Email to a safety contact</dt>
            <dd className="mt-1 flex flex-wrap items-center gap-2 text-sm text-primary">
              <Badge size="sm" color={item.deliveredAt ? "success" : "error"}>{item.deliveredAt ? "Accepted by email service" : "Nobody emailed yet"}</Badge>
              {item.deliveredAt ? formatDateTime(item.deliveredAt) : !item.acknowledgedAt && "Follow the school's backup contact procedure."}
            </dd>
          </div>
          <div>
            <dt className="text-sm font-medium text-tertiary">Acknowledgement by a person</dt>
            <dd className="mt-1 flex flex-wrap items-center gap-2 text-sm text-primary">
              <Badge size="sm" color={item.acknowledgedAt ? "success" : "warning"}>{item.acknowledgedAt ? "Acknowledged" : "Waiting"}</Badge>
              {item.acknowledgedAt && `${item.acknowledgedBy ?? "Unknown"}, ${formatDateTime(item.acknowledgedAt)}`}
            </dd>
          </div>
          {item.disposition && (
            <div className="sm:col-span-2">
              <dt className="text-sm font-medium text-tertiary">Disposition</dt>
              <dd className="mt-1 text-sm break-words text-primary">{item.disposition}</dd>
            </div>
          )}
        </dl>
        <Alerts item={item} />
      </CardBody>
    </Card>
  );
}

/** Mounted per case, so the note always starts empty. */
function AcknowledgeDialog({ item, onClose, onDone }: { item: SafetyCase; onClose: () => void; onDone: () => Promise<void> }) {
  const [text, setText] = useState("");
  const [invalid, setInvalid] = useState("");
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    const parsed = safetyAckBody.safeParse({ disposition: text.trim() });
    if (!parsed.success) return setInvalid("Describe the action taken, in 3 to 500 characters.");
    setBusy(true);
    setFailure("");
    try {
      await api.acknowledgeSafetyCase(item.id, parsed.data.disposition);
      await onDone();
    } catch (e) {
      setFailure(e instanceof Error ? `${e.message} The case is not acknowledged.` : "The case is not acknowledged.");
      setBusy(false);
    }
  }

  return (
    <Modal
      isOpen
      onOpenChange={(open) => !open && !busy && onClose()}
      title="Acknowledge case"
      description={`${CATEGORY[item.category]}: ${item.studentName}`}
      footer={
        <>
          <Button color="secondary" onClick={onClose} isDisabled={busy}>Cancel</Button>
          <Button onClick={() => void submit()} isLoading={busy} showTextWhileLoading>Record acknowledgement</Button>
        </>
      }
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-3">
        <TextArea
          label="Disposition"
          rows={4}
          maxLength={500}
          value={text}
          onChange={(v) => { setText(v); setInvalid(""); }}
          isInvalid={!!invalid}
          isRequired
          validationBehavior="aria"
          hint={invalid || "What you did or will do, and who else was informed."}
        />
        {failure && <p role="alert" className="text-sm font-medium text-error-primary">{failure}</p>}
      </form>
    </Modal>
  );
}

export function Queue() {
  const [filter, setFilter] = useState<SafetyCaseFilter>("open");
  const { data, error, loading, stale, refetch } = useQuery(`safety-cases-${filter}`, () => api.safetyCases(filter), { intervalMs: 15_000 });
  const alerting = useQuery("safety-status", api.safetyStatus, { intervalMs: 60_000 });
  const [target, setTarget] = useState<SafetyCase | null>(null);
  const [status, setStatus] = useState("");
  // Longest waiting first; most recent first once handled.
  const byOpened = [...(data ?? [])].sort((a, b) => a.openedAt.localeCompare(b.openedAt));
  const waiting = byOpened.filter((c) => !c.acknowledgedAt);
  const handled = byOpened.filter((c) => c.acknowledgedAt).reverse();

  return (
    <>
      <PageHeader title="Safety case queue" description="Restricted to designated safety staff. A sent alert is not an acknowledgement." />
      <DeliveryWarning status={alerting.data} failed={!!alerting.error} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ButtonGroup
          size="sm" aria-label="Show cases" selectedKeys={[filter]} disallowEmptySelection
          onSelectionChange={(keys) => setFilter([...keys][0] as SafetyCaseFilter)}
        >
          <ButtonGroupItem id="open">Open</ButtonGroupItem>
          <ButtonGroupItem id="acknowledged">Acknowledged</ButtonGroupItem>
          <ButtonGroupItem id="all">All</ButtonGroupItem>
        </ButtonGroup>
        {alerting.data && (
          <p className="text-sm text-tertiary">
            If nobody acknowledges within {alerting.data.escalationMinutes} minutes, the next contact is alerted.
          </p>
        )}
      </div>
      {loading && <Loading label="Loading safety cases" />}
      {error && !data && <ErrorState error={error} onRetry={refetch} />}
      <p role="status" className={status ? "rounded-lg bg-success-primary px-4 py-3 text-sm font-medium text-success-primary" : "sr-only"}>{status}</p>
      {data && (
        <>
          <StaleBanner show={stale} />
          {filter !== "acknowledged" && (
            <section aria-labelledby="waiting" className="flex flex-col gap-4">
              <h2 id="waiting" className="text-lg font-semibold text-primary">Awaiting acknowledgement ({waiting.length})</h2>
              {waiting.length === 0 && <Card><Empty title="Nothing waiting" description="New cases appear here automatically." /></Card>}
              {waiting.map((c) => <CaseCard key={c.id} item={c} onAcknowledge={() => { setStatus(""); setTarget(c); }} />)}
            </section>
          )}
          {filter !== "open" && (
            <section aria-labelledby="handled" className="flex flex-col gap-4">
              <h2 id="handled" className="text-lg font-semibold text-primary">Acknowledged ({handled.length})</h2>
              {handled.length === 0 && <Card><Empty title="No acknowledged cases" /></Card>}
              {handled.map((c) => <CaseCard key={c.id} item={c} />)}
            </section>
          )}
        </>
      )}
      {target && (
        <AcknowledgeDialog
          key={target.id}
          item={target}
          onClose={() => setTarget(null)}
          onDone={async () => {
            setStatus(`Case for ${target.studentName} acknowledged.`);
            setTarget(null);
            await refetch();
          }}
        />
      )}
    </>
  );
}
