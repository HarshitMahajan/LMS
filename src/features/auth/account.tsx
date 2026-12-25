"use client";

import { useEffect, useRef, useState, type ComponentType, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/base/buttons/button";
import { Form } from "@/components/base/form/form";
import { Input } from "@/components/base/input/input";
import { PageHeader } from "@/components/shell/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Modal } from "@/components/ui/overlay";
import { ErrorState, Loading } from "@/components/ui/states";
import type { Account as AccountData } from "@/domain/contracts";
import type { Role } from "@/domain/enums";
import { ROLE_LABEL } from "@/features/admin/labels";
import { AdminShell } from "@/features/admin/shell";
import { CurriculumShell } from "@/features/curriculum/shell";
import { SafetyShell } from "@/features/safety/shell";
import { StudentShell } from "@/features/student/student-shell";
import { TeacherShell } from "@/features/teacher/teacher-shell";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/use-query";
import { Alert } from "./alert";
import { PASSWORD_HINT } from "./set-password";
import { messageOf } from "./sign-in-forms";

const SHELL: Record<Role, ComponentType<{ children: ReactNode }>> = {
  student: StudentShell, teacher: TeacherShell, school_admin: AdminShell, curriculum: CurriculumShell, safety: SafetyShell,
};

function Details({ rows }: { rows: [string, string][] }) {
  return (
    <Card>
      <CardBody>
        <dl className="grid gap-5 sm:grid-cols-2">
          {rows.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-sm font-medium text-tertiary">{label}</dt>
              <dd className="mt-1 text-md break-words text-primary">{value}</dd>
            </div>
          ))}
        </dl>
      </CardBody>
    </Card>
  );
}

function ChangePassword({ email }: { email: string | null }) {
  const form = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [done, setDone] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setFailure("");
    setDone(false);
    try {
      await api.changePassword(String(data.get("current")), String(data.get("next")));
      form.current?.reset();
      setDone(true);
    } catch (error) {
      setFailure(messageOf(error));
    }
    setBusy(false);
  }
  return (
    <Form ref={form} onSubmit={submit} className="flex max-w-md flex-col gap-5">
      {failure && <Alert>{failure}</Alert>}
      <p role="status" className={done ? "rounded-lg bg-success-primary px-4 py-3 text-sm font-medium text-success-primary" : "sr-only"}>
        {done ? "Password changed. You were signed out on every other device." : ""}
      </p>
      <input type="hidden" name="username" autoComplete="username" value={email ?? ""} />
      <Input label="Current password" name="current" type="password" isRequired hideRequiredIndicator maxLength={200} autoComplete="current-password" />
      <Input label="New password" name="next" type="password" isRequired hideRequiredIndicator minLength={12} maxLength={200} autoComplete="new-password" hint={PASSWORD_HINT} />
      <Button type="submit" size="md" isLoading={busy} showTextWhileLoading className="self-start">Change password</Button>
    </Form>
  );
}

function SignOutEverywhere() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  async function confirm() {
    setBusy(true);
    setFailure("");
    try {
      await api.logoutEverywhere();
      // A full page load clears this person's data from memory.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/sign-in");
    } catch (error) {
      setFailure(messageOf(error));
      setBusy(false);
    }
  }
  return (
    <>
      <Button color="secondary" onClick={() => setOpen(true)}>Sign out everywhere</Button>
      <Modal
        isOpen={open}
        onOpenChange={(value) => !busy && setOpen(value)}
        title="Sign out everywhere?"
        footer={
          <>
            <Button color="secondary" onClick={() => setOpen(false)} isDisabled={busy}>Cancel</Button>
            <Button onClick={confirm} isLoading={busy} showTextWhileLoading>Sign out everywhere</Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          {failure && <Alert>{failure}</Alert>}
          <p className="text-sm text-tertiary">This ends your session on every device, including this one.</p>
        </div>
      </Modal>
    </>
  );
}

function AccountBody({ account }: { account: AccountData }) {
  if (account.kind === "student") {
    return <Details rows={[["Name", account.name], [account.classes.length > 1 ? "Classes" : "Class", account.classes.join(", ") || "No class yet"]]} />;
  }
  return (
    <>
      <Details rows={[["Name", account.name], ["Email", account.email ?? "None on file"], ["Role", ROLE_LABEL[account.role]], ["School", account.schoolName]]} />
      <Card>
        <CardHeader title="Password" description={account.hasPassword ? "Changing it signs you out on your other devices." : undefined} />
        <CardBody>
          {account.hasPassword ? <ChangePassword email={account.email} />
            : <p className="text-md text-tertiary">This account has no password. To use one, ask your school admin for a link to set it.</p>}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Sessions" description="Use this if you left Keystone open on a device you no longer have." />
        <CardBody><SignOutEverywhere /></CardBody>
      </Card>
    </>
  );
}

export function Account() {
  const router = useRouter();
  const me = useQuery("me", api.me);
  const { data, error, refetch } = useQuery("account", api.account);
  const signedOut = me.error?.status === 401;
  useEffect(() => {
    if (signedOut) router.replace("/sign-in?next=/account");
  }, [signedOut, router]);

  if (me.error && !me.data) return <main className="p-6"><ErrorState error={me.error} onRetry={me.refetch} /></main>;
  if (!me.data) return <main className="mx-auto max-w-3xl p-6"><Loading /></main>;
  const Shell = SHELL[me.data.user.role];
  return (
    <Shell>
      <PageHeader title="Your account" />
      {data ? <AccountBody account={data} /> : error ? <Card><ErrorState error={error} onRetry={refetch} /></Card> : <Loading />}
    </Shell>
  );
}
