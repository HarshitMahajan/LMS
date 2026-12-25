"use client";

import { useState } from "react";
import { Button } from "@/components/base/buttons/button";
import { NativeSelect } from "@/components/base/select/select-native";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Modal } from "@/components/ui/overlay";
import { Empty, ErrorState, Loading } from "@/components/ui/states";
import type { User } from "@/domain/contracts";
import { ROLES, type Role } from "@/domain/enums";
import { Alert } from "@/features/auth/alert";
import { SignInForms, enter } from "@/features/auth/sign-in-forms";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/use-query";
import { PublicPage } from "./site-frame";

const ROLE_COPY: Record<Role, { title: string; description: string }> = {
  student: { title: "Student", description: "See today's one next step, practice and take checks." },
  teacher: { title: "Teacher", description: "Watch the class, act on flags, assign work and report." },
  school_admin: { title: "School admin", description: "School report, rosters, people, data requests and audit log." },
  curriculum: { title: "Curriculum staff", description: "Edit, review and publish skills, questions and answer keys." },
  safety: { title: "Safety staff", description: "Handle the restricted safety case queue." },
};

function RoleCard({ role, users, busy, onSignIn }: { role: Role; users: User[]; busy: string | null; onSignIn: (id: string) => void }) {
  const [selected, setSelected] = useState("");
  const id = users.some((u) => u.id === selected) ? selected : users[0].id;
  const copy = ROLE_COPY[role];
  return (
    <Card>
      <CardHeader title={copy.title} description={copy.description} />
      <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <NativeSelect
          label={`Demo ${copy.title.toLowerCase()} account`}
          value={id}
          onChange={(e) => setSelected(e.target.value)}
          options={users.map((u) => ({ value: u.id, label: u.grade ? `${u.name} (grade ${u.grade})` : u.name }))}
          className="min-w-0 flex-1"
          selectClassName="w-full"
        />
        <Button size="md" onClick={() => onSignIn(id)} isLoading={busy === id} isDisabled={busy !== null && busy !== id} showTextWhileLoading>
          Sign in as {copy.title.toLowerCase()}
        </Button>
      </CardBody>
    </Card>
  );
}

function DemoAccounts() {
  const { data, error, loading, refetch } = useQuery("demo-users", api.demoUsers);
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState("");
  const [status, setStatus] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);

  async function signIn(id: string) {
    setBusy(id);
    setFailure("");
    try {
      enter(await api.demoLogin(id));
    } catch (e) {
      setFailure(e instanceof Error ? e.message : "Sign-in failed.");
      setBusy(null);
    }
  }

  async function reset() {
    setResetting(true);
    setFailure("");
    setStatus("");
    try {
      await api.resetDemo();
      await refetch();
      setStatus("Demo data was reset to its starting state.");
    } catch (e) {
      setFailure(e instanceof Error ? e.message : "Reset failed.");
    }
    setResetting(false);
    setConfirmReset(false);
  }

  const active = data?.filter((u) => u.active) ?? [];
  return (
    <section aria-labelledby="demo-heading" className="flex flex-col gap-6 border-t border-secondary pt-8">
      <header>
        <h2 id="demo-heading" className="text-display-xs font-semibold text-primary">Try the demo</h2>
        <p className="mt-2 text-md text-tertiary">Pick a synthetic account to see the product from that role. No password is needed.</p>
      </header>
      {failure && <Alert>{failure}</Alert>}
      <p role="status" className={status ? "rounded-lg bg-success-primary px-4 py-3 text-sm font-medium text-success-primary" : "sr-only"}>{status}</p>
      {loading && <Loading label="Loading demo accounts" />}
      {error && !data && <ErrorState error={error} onRetry={refetch} />}
      {data && active.length === 0 && <Card><Empty title="No demo accounts" description="Reset the demo data to restore the sample accounts." /></Card>}
      {ROLES.map((role) => {
        const users = active.filter((u) => u.role === role);
        return users.length ? <RoleCard key={role} role={role} users={users} busy={busy} onSignIn={signIn} /> : null;
      })}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-secondary pt-6">
        <p className="text-sm text-tertiary">Want a clean start? Resetting discards changes made in the demo.</p>
        <Button color="secondary" onClick={() => setConfirmReset(true)}>Reset demo data</Button>
      </div>
      <Modal
        isOpen={confirmReset}
        onOpenChange={(open) => !resetting && setConfirmReset(open)}
        title="Reset demo data?"
        description="Everything changed in this demo returns to its starting state."
        footer={
          <>
            <Button color="secondary" onClick={() => setConfirmReset(false)} isDisabled={resetting}>Cancel</Button>
            <Button color="primary-destructive" onClick={reset} isLoading={resetting} showTextWhileLoading>Reset data</Button>
          </>
        }
      >
        <p className="text-sm text-tertiary">Assignments, answers, imports and requests created during the demo will be removed for everyone using this demo server.</p>
      </Modal>
    </section>
  );
}

const GOOGLE_ERRORS: Record<string, string> = {
  google: "Google sign-in did not work. Try again, or sign in another way.",
  google_cancelled: "Google sign-in was cancelled.",
  google_no_account: "No active account matches that Google address. Use your school Google account, or ask your school admin to check the email on file.",
};

export interface SignInProps { next: string | null; error: string | null; demo: boolean; google: boolean; canEmailResets: boolean }

/** The server decides which ways to sign in are offered. */
export function SignIn({ next, error, demo, google, canEmailResets }: SignInProps) {
  const message = error && Object.hasOwn(GOOGLE_ERRORS, error) ? GOOGLE_ERRORS[error] : null;
  return (
    <PublicPage title="Sign in" intro={next ? "Sign in to open that page." : undefined}>
      {message && <Alert>{message}</Alert>}
      <SignInForms next={next} google={google} canEmailResets={canEmailResets} />
      {demo && <DemoAccounts />}
    </PublicPage>
  );
}
