"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { NativeSelect } from "@/components/base/select/select-native";
import { Slideout } from "@/components/ui/overlay";
import { ACCOMMODATIONS, STAFF_ROLES, type AccessLink, type AdminClass, type AdminPerson, type StaffRole } from "@/domain/contracts";
import { api } from "@/lib/api";
import { ROLE_LABEL } from "./labels";
import { CopyButton, Failure, useAction } from "./parts";

interface PanelProps {
  person: AdminPerson; classes: AdminClass[]; own: boolean; onClose: () => void;
  /** Reloads the list and announces what happened. */
  onChanged: (message: string) => Promise<void>;
  onLink: (link: AccessLink) => void;
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="flex flex-col items-start gap-3 border-b border-secondary pb-5 last:border-0 last:pb-0">
    <h3 className="text-sm font-semibold text-primary">{title}</h3>
    {children}
  </section>
);

function StudentSections({ person, classes, onChanged }: PanelProps) {
  const current = person.classIds[0] ?? "";
  const [classId, setClassId] = useState(current);
  const [pin, setPin] = useState("");
  const [chosen, setChosen] = useState(person.accommodations);
  const { busy, failure, run } = useAction();
  const target = classes.find((c) => c.id === classId);
  // Values recorded before this list existed stay visible, so saving never drops them silently.
  const options = [...new Set([...ACCOMMODATIONS, ...person.accommodations])];
  const same = chosen.length === person.accommodations.length && chosen.every((a) => person.accommodations.includes(a));

  const move = () => run(async () => {
    await api.transferStudent(person.id, classId);
    await onChanged(`${person.name} moved to ${target?.name}.`);
  });
  const issue = () => run(async () => {
    setPin((await api.issuePin(person.id)).pin);
    await onChanged(`New PIN issued for ${person.name}.`);
  });
  const saveAccommodations = () => run(async () => {
    await api.setAccommodations(person.id, chosen);
    await onChanged(`Accommodations saved for ${person.name}.`);
  });

  return (
    <>
      <Failure>{failure}</Failure>
      <Section title="Class">
        <NativeSelect
          label="Current class"
          value={classId}
          onChange={(e) => setClassId(e.target.value)}
          options={[...(current ? [] : [{ value: "", label: "No class" }]), ...classes.map((c) => ({ value: c.id, label: c.name }))]}
          selectClassName="w-full"
        />
        <p className="text-sm text-tertiary">Open work moves with the student. Finished work stays with the class it was done in.</p>
        <Button color="secondary" isDisabled={busy || classId === current || !target} onClick={move}>Move to this class</Button>
      </Section>
      <Section title="Sign-in PIN">
        {pin ? (
          <div role="status" className="flex flex-col items-start gap-3">
            <p className="text-sm text-secondary">New PIN for {person.name}. It is shown once.</p>
            <p className="rounded-lg bg-secondary px-4 py-2 font-mono text-xl font-semibold tracking-widest text-primary">{pin}</p>
            <CopyButton text={pin} label="Copy PIN" />
          </div>
        ) : (
          <>
            <p className="text-sm text-tertiary">{person.signIn === "ready" ? "Issuing a new PIN stops the current one and signs the student out." : "This student has no PIN yet."}</p>
            <Button color="secondary" isDisabled={busy} onClick={issue}>Issue a new PIN</Button>
          </>
        )}
      </Section>
      <Section title="Accommodations">
        <p className="text-sm text-tertiary">Recorded with each new attempt. Earlier results keep what applied then.</p>
        {options.map((a) => (
          <Checkbox key={a} label={a} isSelected={chosen.includes(a)} onChange={(on) => setChosen((list) => (on ? [...list, a] : list.filter((x) => x !== a)))} />
        ))}
        <Button color="secondary" isDisabled={busy || same} onClick={saveAccommodations}>Save accommodations</Button>
      </Section>
    </>
  );
}

function StaffSections({ person, onChanged, onLink }: PanelProps) {
  const [role, setRole] = useState(person.role as StaffRole);
  const { busy, failure, run } = useAction();
  const ready = person.signIn === "ready";

  const changeRole = () => run(async () => {
    await api.changeRole(person.id, role);
    await onChanged(`${person.name}'s role is now ${ROLE_LABEL[role].toLowerCase()}.`);
  });
  const createLink = () => run(async () => onLink(await (ready ? api.sendReset : api.sendInvite)(person.id)));

  if (person.managedBy) {
    return (
      <Section title="Role and sign-in link">
        <p className="text-sm text-secondary">
          {person.managedBy === "safety_team"
            ? "This person can read restricted safety cases. Only the safety team can create their sign-in links or change the team. If nobody on the team can sign in, ask the Keystone operator for a link."
            : "This person can publish lessons for every school. Only the Keystone operator can change their role or create their sign-in links."}
        </p>
      </Section>
    );
  }
  return (
    <>
      <Failure>{failure}</Failure>
      <Section title="Role">
        <NativeSelect label="Role" value={role} onChange={(e) => setRole(e.target.value as StaffRole)} options={STAFF_ROLES.filter((r) => r !== "safety").map((r) => ({ value: r, label: ROLE_LABEL[r] }))} selectClassName="w-full" />
        <p className="text-sm text-tertiary">Changing the role signs them out{person.role === "teacher" ? " and removes them from their classes" : ""}. Safety staff are added by the safety team.</p>
        <Button color="secondary" isDisabled={busy || role === person.role} onClick={changeRole}>Change role</Button>
      </Section>
      <Section title="Sign-in link">
        <p className="text-sm text-tertiary">
          {ready ? "Creates a link to choose a new password. The current password works until the link is used." : "Creates a new link to choose a password. Any earlier link stops working."}
        </p>
        <Button color="secondary" isDisabled={busy} onClick={createLink}>{ready ? "Create reset link" : person.signIn === "invited" ? "Resend invite" : "Create invite"}</Button>
      </Section>
    </>
  );
}

function AccessSection({ person, onChanged }: PanelProps) {
  const [confirming, setConfirming] = useState(false);
  const { busy, failure, run } = useAction();
  const reactivate = () => run(async () => {
    await api.reactivateUser(person.id);
    await onChanged(`${person.name} was reactivated.`);
  });
  const deactivate = () => run(async () => {
    await api.deactivateUser(person.id);
    await onChanged(`${person.name} was deactivated.`);
    setConfirming(false);
  });
  return (
    <Section title="Access">
      {!person.active && person.role === "safety" ? (
        <p className="text-sm text-tertiary">This account is deactivated. Only the safety team can let this person back in.</p>
      ) : !person.active ? (
        <>
          <p className="text-sm text-tertiary">This account is deactivated. Reactivating restores access with its history.</p>
          <Button color="secondary" isLoading={busy} showTextWhileLoading onClick={reactivate}>Reactivate account</Button>
        </>
      ) : confirming ? (
        <>
          <p role="alert" className="text-sm text-secondary">{person.name} loses access immediately. Their history is kept. To remove data, record a data request.{person.role === "safety" && " The safety team is told, and only it can undo this."}</p>
          <div className="flex flex-wrap gap-3">
            <Button color="secondary" isDisabled={busy} onClick={() => setConfirming(false)}>Cancel</Button>
            <Button color="primary-destructive" isLoading={busy} showTextWhileLoading onClick={deactivate}>Deactivate now</Button>
          </div>
        </>
      ) : <Button color="secondary-destructive" onClick={() => setConfirming(true)}>Deactivate account</Button>}
      <Failure>{failure}</Failure>
    </Section>
  );
}

/** Everything an admin can do for one person. Mount it with a key per person. */
export function PersonPanel(props: PanelProps) {
  const { person, own, onClose } = props;
  return (
    <Slideout isOpen onOpenChange={(open) => !open && onClose()} title={person.name} description={[ROLE_LABEL[person.role], person.email ?? person.externalId].filter(Boolean).join(" · ")}>
      <div className="flex flex-col gap-5">
        {own ? (
          <div className="flex flex-col items-start gap-3">
            <p className="text-sm text-secondary">This is your account. Another admin has to change your role or deactivate you.</p>
            <Button color="secondary" href="/account">Open account settings</Button>
          </div>
        ) : (
          <>
            {person.active && (person.role === "student" ? <StudentSections {...props} /> : <StaffSections {...props} />)}
            <AccessSection {...props} />
          </>
        )}
      </div>
    </Slideout>
  );
}
