"use client";

import { useState, type FormEvent } from "react";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/select-native";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Modal } from "@/components/ui/overlay";
import { Empty, ErrorState, Loading } from "@/components/ui/states";
import { safetyColleagueBody, type AccessLink, type SafetyTeam } from "@/domain/contracts";
import { ROLE_LABEL, actionLabel } from "@/features/admin/labels";
import { Failure, LinkDialog, Success, issueFor, useAction } from "@/features/admin/parts";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useQuery } from "@/lib/use-query";

const RECENT_MS = 14 * 24 * 3_600_000;

function AddColleague({ candidates, onClose, onAdded }: { candidates: SafetyTeam["candidates"]; onClose: () => void; onAdded: (link: AccessLink) => void }) {
  const [who, setWho] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [invalid, setInvalid] = useState<{ name?: string; email?: string }>({});
  const { busy, failure, run } = useAction();

  function submit(event: FormEvent) {
    event.preventDefault();
    if (who) return void run(async () => onAdded(await api.grantSafety(who)));
    const parsed = safetyColleagueBody.safeParse({ name, email });
    if (!parsed.success) return setInvalid({ name: issueFor(parsed.error, "name"), email: issueFor(parsed.error, "email") });
    void run(async () => onAdded(await api.addSafetyColleague(parsed.data)));
  }

  return (
    <Modal
      isOpen
      onOpenChange={(open) => !open && !busy && onClose()}
      title="Add a safety colleague"
      description="They will be able to read every safety case at your school."
      footer={
        <>
          <Button color="secondary" onClick={onClose} isDisabled={busy}>Cancel</Button>
          <Button type="submit" form="colleague-form" isLoading={busy} showTextWhileLoading>Add and create link</Button>
        </>
      }
    >
      <form id="colleague-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        <NativeSelect
          label="Person" value={who} onChange={(e) => setWho(e.target.value)} selectClassName="w-full"
          options={[{ value: "", label: "Someone new" }, ...candidates.map((c) => ({ value: c.id, label: `${c.name} (${ROLE_LABEL[c.role]})` }))]}
        />
        {who ? (
          <p className="text-sm text-tertiary">Their role changes to safety staff. They are signed out, removed from their classes, and choose a new password.</p>
        ) : (
          <>
            <Input label="Full name" value={name} onChange={(v) => { setName(v); setInvalid((x) => ({ ...x, name: undefined })); }} isRequired isInvalid={!!invalid.name} hint={invalid.name} validationBehavior="aria" autoComplete="off" />
            <Input label="Work email" type="email" value={email} onChange={(v) => { setEmail(v); setInvalid((x) => ({ ...x, email: undefined })); }} isRequired isInvalid={!!invalid.email} hint={invalid.email} validationBehavior="aria" autoComplete="off" />
          </>
        )}
        <Failure>{failure}</Failure>
      </form>
    </Modal>
  );
}

/** Who can read cases, and what was recorded about cases and the team. */
export function Team() {
  const { data, error, loading, refetch } = useQuery("safety-team", api.safetyTeam);
  const log = useQuery("safety-log", api.safetyLog, { intervalMs: 60_000 });
  const [adding, setAdding] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [link, setLink] = useState<AccessLink | null>(null);
  const [status, setStatus] = useState("");
  const { busy, failure, run } = useAction();
  const [now] = useState(() => Date.now());
  const changes = (log.data ?? []).filter((e) => e.action.startsWith("safety_team.") && Date.parse(e.at) > now - RECENT_MS).slice(0, 5);

  const reload = () => Promise.all([refetch(), log.refetch()]);
  const done = (message: string) => (next: AccessLink) => { setAdding(false); setLink(next); setStatus(message.replace("{name}", next.name)); void reload(); };

  return (
    <section aria-labelledby="safety-team" className="flex flex-col gap-4 border-t border-secondary pt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="safety-team" className="text-lg font-semibold text-primary">Safety team</h2>
          <p className="text-sm text-tertiary">Only these people can read cases. School admins cannot add anyone here or create their sign-in links, but they can deactivate an account.</p>
        </div>
        {data && <Button color="secondary" onClick={() => { setStatus(""); setAdding(true); }}>Add colleague</Button>}
      </div>
      <Success>{status}</Success>
      <Failure>{failure}</Failure>
      {changes.length > 0 && (
        <div role="note" aria-label="Recent changes to the safety team" className="flex flex-col gap-2 rounded-lg bg-warning-primary px-4 py-3 text-sm text-warning-primary">
          <p className="font-semibold">The team changed in the last two weeks. Check that you expected this.</p>
          <ul className="list-disc space-y-1 pl-5">{changes.map((e) => <li key={e.id} className="break-words">{`${formatDateTime(e.at)}: ${e.target}, by ${e.actor}`}</li>)}</ul>
        </div>
      )}
      {loading && <Loading label="Loading the safety team" />}
      {error && !data && <ErrorState error={error} onRetry={refetch} />}
      {data && (
        <Card>
          {data.members.length === 0 && <Empty title="No safety staff" />}
          <ul className="divide-y divide-secondary empty:hidden">
            {data.members.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 md:px-6">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium break-words text-primary">
                    {m.name}
                    {!m.active ? <Badge size="sm" color="gray">Deactivated</Badge> : !m.hasPassword && <Badge size="sm" color="blue">No password yet</Badge>}
                  </p>
                  <p className="text-sm break-all text-tertiary">{m.email}</p>
                </div>
                {m.active ? (
                  <Button
                    color="link-color" isDisabled={busy} aria-label={`${m.hasPassword ? "Create reset link" : "Create invite link"} for ${m.name}`}
                    onClick={() => void run(async () => done("A link was created for {name}.")(await api.safetyColleagueLink(m.id)))}
                  >{m.hasPassword ? "Create reset link" : "Create invite link"}</Button>
                ) : (
                  <Button
                    color="link-color" isDisabled={busy} aria-label={`Reactivate ${m.name}`}
                    onClick={() => void run(async () => done("{name} is back on the team.")(await api.grantSafety(m.id)))}
                  >Reactivate</Button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
      <div className="flex flex-col items-start gap-3">
        <Button color="link-color" aria-expanded={showLog} onClick={() => setShowLog((on) => !on)}>{showLog ? "Hide safety log" : "Show safety log"}</Button>
        {showLog && (
          <Card className="w-full">
            <CardHeader title="Safety log" description="The latest 100 entries about cases, alerts, contacts and the team. School admins do not see the entries about cases." />
            <CardBody>
              {log.error && !log.data && <ErrorState error={log.error} onRetry={log.refetch} />}
              {log.loading && <Loading label="Loading the safety log" />}
              {log.data?.length === 0 && <Empty title="Nothing recorded yet" />}
              <ul className="divide-y divide-secondary empty:hidden">
                {log.data?.map((e) => (
                  <li key={e.id} className="py-2 text-sm">
                    <p className="font-medium text-primary">{actionLabel(e.action)}</p>
                    <p className="break-words text-tertiary">{`${formatDateTime(e.at)}, ${e.actor}. ${e.target}`}</p>
                  </li>
                ))}
              </ul>
            </CardBody>
          </Card>
        )}
      </div>
      {adding && data && <AddColleague candidates={data.candidates} onClose={() => setAdding(false)} onAdded={done("{name} was added to the safety team.")} />}
      {link && <LinkDialog link={link} onClose={() => setLink(null)} />}
    </section>
  );
}
