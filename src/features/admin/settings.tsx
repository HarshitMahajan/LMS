"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp, Plus } from "@untitledui/icons";
import { Badge } from "@/components/base/badges/badges";
import { ButtonUtility } from "@/components/base/buttons/button-utility";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/select-native";
import { PageHeader } from "@/components/shell/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Modal } from "@/components/ui/overlay";
import { Empty, ErrorState, Loading, StaleBanner } from "@/components/ui/states";
import {
  AUTHORIZATION_KINDS, authorizationBody, safetyContactBody, schoolBody,
  type AuthorizationDto, type AuthorizationKind, type SafetyContactDto, type SchoolSettings,
} from "@/domain/contracts";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/use-query";
import { AUTHORIZATION_LABEL } from "./labels";
import { Failure, Success, issueFor, useAction } from "./parts";

type Saved = (next: SchoolSettings, message: string) => void;
/** Authorization dates are calendar days stored at UTC midnight, so they are shown in UTC. */
const dayFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const formatDay = (iso: string) => dayFormat.format(new Date(iso));

function Details({ data, onSaved }: { data: SchoolSettings; onSaved: Saved }) {
  const [name, setName] = useState(data.name);
  const [timeZone, setTimeZone] = useState(data.timeZone);
  const [invalid, setInvalid] = useState<string>();
  const { busy, failure, run } = useAction();
  const zones = [...new Set([data.timeZone, ...Intl.supportedValuesOf("timeZone"), "UTC"])].sort();

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = schoolBody.safeParse({ name, timeZone });
    if (!parsed.success) return setInvalid(issueFor(parsed.error, "name"));
    void run(async () => onSaved(await api.updateSchool(parsed.data), "School details saved."));
  }
  return (
    <Card>
      <CardHeader title="School details" />
      <CardBody>
        <form onSubmit={submit} noValidate className="grid items-start gap-4 md:grid-cols-2">
          <Input label="School name" value={name} onChange={(v) => { setName(v); setInvalid(undefined); }} isRequired isInvalid={!!invalid} hint={invalid} validationBehavior="aria" maxLength={120} />
          <NativeSelect label="Time zone" value={timeZone} onChange={(e) => setTimeZone(e.target.value)} options={zones.map((z) => ({ value: z, label: z.replaceAll("_", " ") }))} hint="Sets where each school day starts in reports." selectClassName="w-full" />
          <div className="flex flex-col items-start gap-3 md:col-span-2">
            <Failure>{failure}</Failure>
            <Button type="submit" isLoading={busy} showTextWhileLoading isDisabled={name === data.name && timeZone === data.timeZone}>Save details</Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

function ContactForm({ contact, onClose, onSaved }: { contact: SafetyContactDto | null; onClose: () => void; onSaved: Saved }) {
  const [name, setName] = useState(contact?.name ?? "");
  const [email, setEmail] = useState(contact?.email ?? "");
  const [invalid, setInvalid] = useState<{ name?: string; email?: string }>({});
  const { busy, failure, run } = useAction();

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = safetyContactBody.safeParse({ name, email });
    if (!parsed.success) return setInvalid({ name: issueFor(parsed.error, "name"), email: issueFor(parsed.error, "email") });
    void run(async () => {
      if (contact) onSaved(await api.updateSafetyContact(contact.id, parsed.data), "Safety contact updated.");
      else onSaved(await api.addSafetyContact(parsed.data), "Safety contact added.");
    });
  }
  return (
    <Modal
      isOpen
      onOpenChange={(open) => !open && !busy && onClose()}
      title={contact ? "Edit safety contact" : "Add a safety contact"}
      description="Choose an adult your school has approved to handle student safety."
      footer={
        <>
          <Button color="secondary" onClick={onClose} isDisabled={busy}>Cancel</Button>
          <Button type="submit" form="contact-form" isLoading={busy} showTextWhileLoading>{contact ? "Save contact" : "Add contact"}</Button>
        </>
      }
    >
      <form id="contact-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Input label="Full name" value={name} onChange={(v) => { setName(v); setInvalid((x) => ({ ...x, name: undefined })); }} isRequired isInvalid={!!invalid.name} hint={invalid.name} validationBehavior="aria" autoComplete="off" />
        <Input label="Email" type="email" value={email} onChange={(v) => { setEmail(v); setInvalid((x) => ({ ...x, email: undefined })); }} isRequired isInvalid={!!invalid.email} hint={invalid.email} validationBehavior="aria" autoComplete="off" />
        <Failure>{failure}</Failure>
      </form>
    </Modal>
  );
}

const Warning = ({ children }: { children: string }) => <p className="rounded-lg bg-warning-primary px-4 py-3 text-sm font-medium text-warning-primary">{children}</p>;

function Contacts({ data, onSaved }: { data: SchoolSettings; onSaved: Saved }) {
  const [form, setForm] = useState<{ contact: SafetyContactDto | null } | null>(null);
  const { busy, failure, run } = useAction();
  const active = data.safetyContacts.filter((c) => c.active);
  const inactive = data.safetyContacts.filter((c) => !c.active);

  const setActive = (c: SafetyContactDto, on: boolean) => run(async () =>
    onSaved(await api.updateSafetyContact(c.id, { name: c.name, email: c.email, active: on }), `${c.name} was ${on ? "added back to" : "removed from"} the alert list.`));
  function move(index: number, by: 1 | -1) {
    const ids = active.map((c) => c.id);
    [ids[index], ids[index + by]] = [ids[index + by], ids[index]];
    void run(async () => onSaved(await api.orderSafetyContacts(ids), "Alert order saved."));
  }
  return (
    <div id="safety-contacts" className="scroll-mt-6">
      <Card>
        <CardHeader title="Safety contacts" description="Alerted in this order when a student may be at risk." actions={<Button color="secondary" iconLeading={Plus} onClick={() => setForm({ contact: null })}>Add contact</Button>} />
        {(active.length === 0 || !data.emailConfigured || failure) && (
          <div className="flex flex-col gap-3 px-4 py-4 md:px-6">
            {active.length === 0 && <Warning>No safety contact is set. Nobody is emailed when a safety case opens.</Warning>}
            {!data.emailConfigured && <Warning>Email is not set up for this workspace, so contacts are not emailed. Cases still appear in the safety queue, which safety staff must check.</Warning>}
            <Failure>{failure}</Failure>
          </div>
        )}
        <ul className="divide-y divide-secondary">
          {[...active, ...inactive].map((c, i) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 md:px-6">
              <div className="min-w-0 flex-1 basis-48">
                <p className="text-sm font-semibold break-words text-primary">{c.active && `${i + 1}. `}{c.name} {!c.active && <Badge size="sm" color="gray">Not alerted</Badge>}</p>
                <p className="text-sm break-all text-tertiary">{c.email}</p>
              </div>
              <div className="flex items-center gap-3">
                {c.active && active.length > 1 && (
                  <>
                    <ButtonUtility icon={ArrowUp} color="tertiary" tooltip={`Move ${c.name} up`} isDisabled={busy || i === 0} onClick={() => move(i, -1)} />
                    <ButtonUtility icon={ArrowDown} color="tertiary" tooltip={`Move ${c.name} down`} isDisabled={busy || i === active.length - 1} onClick={() => move(i, 1)} />
                  </>
                )}
                <Button color="link-color" aria-label={`Edit ${c.name}`} isDisabled={busy} onClick={() => setForm({ contact: c })}>Edit</Button>
                <Button color="link-gray" aria-label={`${c.active ? "Stop alerting" : "Alert again"}: ${c.name}`} isDisabled={busy} onClick={() => setActive(c, !c.active)}>{c.active ? "Stop alerting" : "Alert again"}</Button>
              </div>
            </li>
          ))}
        </ul>
      </Card>
      {form && <ContactForm contact={form.contact} onClose={() => setForm(null)} onSaved={(next, message) => { setForm(null); onSaved(next, message); }} />}
    </div>
  );
}

const today = () => new Date().toLocaleDateString("en-CA");

function AuthorizationForm({ onClose, onSaved }: { onClose: () => void; onSaved: Saved }) {
  const people = useQuery("admin-people", api.adminPeople);
  const [kind, setKind] = useState<AuthorizationKind>("school_agreement");
  const [subject, setSubject] = useState("");
  const [grantedByName, setGrantedBy] = useState("");
  const [documentRef, setDocument] = useState("");
  const [grantedAt, setGranted] = useState(today);
  const [expiresAt, setExpires] = useState("");
  const [invalid, setInvalid] = useState<Record<string, string | undefined>>({});
  const { busy, failure, run } = useAction();
  const personal = kind === "guardian_consent" || kind === "staff_access";
  const choices = people.data?.filter((p) => p.active && (p.role === "student") === (kind === "guardian_consent")) ?? [];

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = authorizationBody.safeParse({ kind, subjectUserId: personal ? subject || null : null, grantedByName, documentRef, grantedAt, expiresAt: expiresAt || null });
    const next: Record<string, string | undefined> = { subject: personal && !subject ? "Choose a person." : undefined };
    if (!parsed.success) for (const field of ["grantedByName", "documentRef", "grantedAt", "expiresAt"]) next[field] = issueFor(parsed.error, field);
    setInvalid(next);
    if (!parsed.success || next.subject) return;
    void run(async () => onSaved(await api.addAuthorization(parsed.data), "Authorization recorded."));
  }
  const field = (name: string) => ({ isInvalid: !!invalid[name], hint: invalid[name], validationBehavior: "aria" as const });
  return (
    <Modal
      isOpen
      onOpenChange={(open) => !open && !busy && onClose()}
      title="Record an authorization"
      description="Records that a signed document exists. The document itself stays with your school."
      footer={
        <>
          <Button color="secondary" onClick={onClose} isDisabled={busy}>Cancel</Button>
          <Button type="submit" form="authorization-form" isLoading={busy} showTextWhileLoading>Record authorization</Button>
        </>
      }
    >
      <form id="authorization-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        <NativeSelect label="Type" value={kind} onChange={(e) => { setKind(e.target.value as AuthorizationKind); setSubject(""); setInvalid({}); }} options={AUTHORIZATION_KINDS.map((k) => ({ value: k, label: AUTHORIZATION_LABEL[k] }))} selectClassName="w-full" />
        {personal && (
          <NativeSelect
            label={kind === "guardian_consent" ? "Student" : "Staff member"}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            aria-invalid={invalid.subject ? true : undefined}
            hint={invalid.subject ?? (people.error ? "People could not be loaded. Close this and try again." : undefined)}
            options={[{ value: "", label: people.data ? "Choose a person" : "Loading people" }, ...choices.map((p) => ({ value: p.id, label: p.name }))]}
            selectClassName="w-full"
          />
        )}
        <Input label="Granted by" placeholder="Name of the person who signed" value={grantedByName} onChange={setGrantedBy} isRequired {...field("grantedByName")} />
        <Input label="Document reference" placeholder="File name, folder or contract number" value={documentRef} onChange={setDocument} isRequired {...field("documentRef")} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input type="date" label="Starts" value={grantedAt} onChange={setGranted} isRequired {...field("grantedAt")} />
          <Input type="date" label="Ends (optional)" value={expiresAt} onChange={setExpires} {...field("expiresAt")} />
        </div>
        <Failure>{failure}</Failure>
      </form>
    </Modal>
  );
}

const STATUS = {
  active: { label: "In force", color: "success" }, upcoming: { label: "Not started", color: "blue" },
  expired: { label: "Expired", color: "warning" }, revoked: { label: "Revoked", color: "gray" },
} as const;

function Authorizations({ data, onSaved }: { data: SchoolSettings; onSaved: Saved }) {
  const [adding, setAdding] = useState(false);
  const [target, setTarget] = useState<AuthorizationDto | null>(null);
  const { busy, failure, run, clear } = useAction();
  const revoke = () => target && run(async () => {
    onSaved(await api.revokeAuthorization(target.id), "Authorization revoked.");
    setTarget(null);
  });
  return (
    <div id="authorizations" className="scroll-mt-6">
      <Card>
        <CardHeader title="Authorizations" description="What was agreed, by whom, and where the signed document is." actions={<Button color="secondary" iconLeading={Plus} onClick={() => setAdding(true)}>Record authorization</Button>} />
        {data.authorizations.length === 0 && <Empty title="Nothing recorded" description="Start with your school's agreement to use Keystone." />}
        <ul className="divide-y divide-secondary">
          {data.authorizations.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 md:px-6">
              <div className="min-w-0 flex-1 basis-56">
                <p className="text-sm font-semibold text-primary">{AUTHORIZATION_LABEL[a.kind]}{a.subjectName && `: ${a.subjectName}`} <Badge size="sm" color={STATUS[a.status].color}>{STATUS[a.status].label}</Badge></p>
                <p className="text-sm break-words text-tertiary">Granted by {a.grantedByName}. {a.documentRef && `Document: ${a.documentRef}`}</p>
                <p className="text-sm text-tertiary">From {formatDay(a.grantedAt)}{a.expiresAt ? ` to ${formatDay(a.expiresAt)}` : ", no end date"}{a.revokedAt && `. Revoked ${formatDay(a.revokedAt)}`}</p>
              </div>
              {!a.revokedAt && <Button color="link-destructive" aria-label={`Revoke ${AUTHORIZATION_LABEL[a.kind]}${a.subjectName ? ` for ${a.subjectName}` : ""}`} onClick={() => { clear(); setTarget(a); }}>Revoke</Button>}
            </li>
          ))}
        </ul>
      </Card>
      {adding && <AuthorizationForm onClose={() => setAdding(false)} onSaved={(next, message) => { setAdding(false); onSaved(next, message); }} />}
      <Modal
        isOpen={target !== null}
        onOpenChange={(open) => !open && !busy && setTarget(null)}
        title="Revoke this authorization?"
        description={target ? AUTHORIZATION_LABEL[target.kind] : undefined}
        footer={
          <>
            <Button color="secondary" onClick={() => setTarget(null)} isDisabled={busy}>Cancel</Button>
            <Button color="primary-destructive" isLoading={busy} showTextWhileLoading onClick={revoke}>Revoke</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <p className="text-sm text-tertiary">The record stays, marked as revoked today. This does not sign anyone out. Deactivate accounts on the People page if access must end.</p>
          <Failure>{failure}</Failure>
        </div>
      </Modal>
    </div>
  );
}

export function Settings() {
  const { data, error, loading, stale, refetch, setData } = useQuery("admin-school", api.schoolSettings);
  const [status, setStatus] = useState("");
  const loaded = data !== undefined;
  // The checklist links to a section, which does not exist until the data has arrived.
  useEffect(() => {
    if (loaded && window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, [loaded]);
  const onSaved: Saved = (next, message) => {
    setData(next);
    setStatus(message);
  };
  return (
    <>
      <PageHeader title="School settings" description="School details, who is alerted about safety, and what has been authorized." />
      {loading && <Loading label="Loading school settings" />}
      {error && !data && <ErrorState error={error} onRetry={refetch} />}
      <Success>{status}</Success>
      {data && (
        <>
          <StaleBanner show={stale} />
          <Details data={data} onSaved={onSaved} />
          <Contacts data={data} onSaved={onSaved} />
          <Authorizations data={data} onSaved={onSaved} />
        </>
      )}
    </>
  );
}
