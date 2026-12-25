"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Tab, TabList, TabPanel, Tabs } from "@/components/application/tabs/tabs";
import { Button } from "@/components/base/buttons/button";
import { Form } from "@/components/base/form/form";
import { Input } from "@/components/base/input/input";
import { Card, CardBody } from "@/components/ui/card";
import type { Me } from "@/domain/contracts";
import { API_BASE, api } from "@/lib/api";
import { Alert } from "./alert";
import { destination } from "./paths";

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong. Try again.");

/** A full page load, so nothing from the previous person on a shared device stays in memory. */
export const enter = (me: Me, next: string | null = null) => window.location.assign(destination(me.user.role, next));

interface Options { next: string | null; google: boolean; canEmailResets: boolean }

function GoogleButton({ next }: { next: string | null }) {
  // An API route that redirects to Google, so the app's own router cannot open it.
  const path = `${API_BASE}/api/auth/google${next ? `?next=${encodeURIComponent(next)}` : ""}`;
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  const leave = () => window.location.assign(path);
  return (
    <div className="border-t border-secondary pt-5">
      <Button color="secondary" size="lg" className="w-full" onClick={leave}>Continue with Google</Button>
    </div>
  );
}

function SignInForm({ signIn, next, children }: { signIn: (data: FormData) => Promise<Me>; next: string | null; children: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setFailure("");
    try {
      enter(await signIn(data), next);
    } catch (error) {
      setFailure(messageOf(error));
      setBusy(false);
    }
  }
  return (
    <Form onSubmit={submit} className="flex flex-col gap-5">
      {failure && <Alert>{failure}</Alert>}
      {children}
      <Button type="submit" size="lg" isLoading={busy} showTextWhileLoading className="w-full">Sign in</Button>
    </Form>
  );
}

const field = (data: FormData, name: string) => String(data.get(name) ?? "");

function StudentForm({ next }: { next: string | null }) {
  return (
    <SignInForm next={next} signIn={(data) => api.signInStudent(field(data, "classCode"), field(data, "studentId"), field(data, "pin"))}>
      <Input label="Class code" name="classCode" isRequired hideRequiredIndicator maxLength={40} autoComplete="off" spellCheck="false" hint="Your teacher has this code." />
      <Input label="School student ID" name="studentId" isRequired hideRequiredIndicator maxLength={40} autoComplete="off" spellCheck="false" />
      {/* one-time-code keeps browsers from offering to save the PIN on a shared device. */}
      <Input label="6-digit PIN" name="pin" type="password" inputMode="numeric" pattern="[0-9]{6}" isRequired hideRequiredIndicator maxLength={6} autoComplete="one-time-code" hint="Forgot it? Ask your teacher for a new one." />
    </SignInForm>
  );
}

function ForgotPassword({ canEmailResets, onBack }: { canEmailResets: boolean; onBack: () => void }) {
  const [state, setState] = useState<"idle" | "busy" | "emailed" | "ask_admin">(canEmailResets ? "idle" : "ask_admin");
  const [failure, setFailure] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = field(new FormData(event.currentTarget), "email");
    setState("busy");
    setFailure("");
    try {
      setState((await api.forgotPassword(email)).emailed ? "emailed" : "ask_admin");
    } catch (error) {
      setFailure(messageOf(error));
      setState("idle");
    }
  }
  return (
    <div className="flex flex-col gap-5">
      <h2 className="text-lg font-semibold text-primary">Reset your password</h2>
      {state === "ask_admin" && (
        <p role="status" className="text-md text-tertiary">Password reset by email is not available here. Ask your school admin to create a reset link for you.</p>
      )}
      {state === "emailed" && (
        <p role="status" className="text-md text-tertiary">If that address belongs to an account with a password, a reset link is on its way. It works once, for 24 hours. Nothing after a few minutes? Ask your school admin.</p>
      )}
      {(state === "idle" || state === "busy") && (
        <Form onSubmit={submit} className="flex flex-col gap-5">
          {failure && <Alert>{failure}</Alert>}
          <Input label="Work email" name="email" type="email" isRequired hideRequiredIndicator maxLength={254} autoComplete="username" />
          <Button type="submit" size="lg" isLoading={state === "busy"} showTextWhileLoading className="w-full">Email me a reset link</Button>
        </Form>
      )}
      <Button color="link-color" size="md" onClick={onBack} className="self-start">Back to sign-in</Button>
    </div>
  );
}

function StaffForm({ next, canEmailResets }: { next: string | null; canEmailResets: boolean }) {
  const [forgot, setForgot] = useState(false);
  if (forgot) return <ForgotPassword canEmailResets={canEmailResets} onBack={() => setForgot(false)} />;
  return (
    <div className="flex flex-col gap-5">
      <SignInForm next={next} signIn={(data) => api.signInStaff(field(data, "email"), field(data, "password"))}>
        <Input label="Work email" name="email" type="email" isRequired hideRequiredIndicator maxLength={254} autoComplete="username" />
        <Input label="Password" name="password" type="password" isRequired hideRequiredIndicator maxLength={200} autoComplete="current-password" />
      </SignInForm>
      <Button color="link-color" size="md" onClick={() => setForgot(true)} className="self-start">Forgot password?</Button>
    </div>
  );
}

export function SignInForms({ next, google, canEmailResets }: Options) {
  // Students are the default, except when someone was on their way to a staff page.
  const staffPage = next !== null && !next.startsWith("/learn") && !next.startsWith("/account");
  return (
    <Card>
      <CardBody>
        <Tabs defaultSelectedKey={staffPage ? "staff" : "student"} keyboardActivation="automatic" className="gap-6">
          <TabList aria-label="Who is signing in" type="button-border" size="md" fullWidth>
            <Tab id="student" label="Student" />
            <Tab id="staff" label="Staff" />
          </TabList>
          <TabPanel id="student"><StudentForm next={next} /></TabPanel>
          <TabPanel id="staff"><StaffForm next={next} canEmailResets={canEmailResets} /></TabPanel>
          {google && <GoogleButton next={next} />}
        </Tabs>
      </CardBody>
    </Card>
  );
}
