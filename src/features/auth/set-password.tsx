"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import { LinkBroken01 } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { Form } from "@/components/base/form/form";
import { Input } from "@/components/base/input/input";
import { Card, CardBody } from "@/components/ui/card";
import { Empty, ErrorState, Loading } from "@/components/ui/states";
import type { LinkPreview, LinkPurpose } from "@/domain/contracts";
import { PublicPage } from "@/features/public/site-frame";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/use-query";
import { Alert } from "./alert";
import { enter, messageOf } from "./sign-in-forms";

const COPY = {
  invite: { title: "Set up your account", intro: "Choose a password to start using Keystone.", action: "Set password and sign in" },
  reset: { title: "Set a new password", intro: "Your old password stops working, and you are signed out everywhere else.", action: "Save password and sign in" },
};
export const PASSWORD_HINT = "At least 12 characters. Three or four unrelated words work well.";

function PasswordForm({ token, purpose, person }: { token: string; purpose: LinkPurpose; person: LinkPreview }) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password") ?? "");
    setBusy(true);
    setFailure("");
    try {
      enter(await api.acceptLink(token, purpose, password));
    } catch (error) {
      setFailure(messageOf(error));
      setBusy(false);
    }
  }
  return (
    <Card>
      <CardBody>
        <Form onSubmit={submit} className="flex flex-col gap-5">
          <p className="text-md text-secondary">{person.name}, {person.schoolName}</p>
          {failure && <Alert>{failure}</Alert>}
          <Input label="Work email" type="email" value={person.email} isReadOnly autoComplete="username" />
          <Input label="New password" name="password" type="password" isRequired hideRequiredIndicator minLength={12} maxLength={200} autoComplete="new-password" hint={PASSWORD_HINT} />
          <Button type="submit" size="lg" isLoading={busy} showTextWhileLoading className="w-full">{COPY[purpose].action}</Button>
        </Form>
      </CardBody>
    </Card>
  );
}

const DeadLink = ({ description }: { description: string }) => (
  <Card>
    <Empty icon={LinkBroken01} title="This link does not work" description={description} action={<Button href="/sign-in">Go to sign-in</Button>} />
  </Card>
);

function OpenLink({ token, purpose }: { token: string; purpose: LinkPurpose }) {
  const { data, error, refetch } = useQuery(`link:${purpose}:${token}`, () => api.previewLink(token, purpose));
  if (error?.status === 404) return <DeadLink description={error.message} />;
  if (data) return <PasswordForm token={token} purpose={purpose} person={data} />;
  return error ? <Card><ErrorState error={error} onRetry={refetch} /></Card> : <Loading label="Checking your link" />;
}

const onHashChange = (notify: () => void) => {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
};

/** Invite and reset links carry their token after "#", so only this page can read it. */
export function SetPassword({ purpose }: { purpose: LinkPurpose }) {
  const token = useSyncExternalStore(onHashChange, () => window.location.hash.slice(1), () => null);
  return (
    <PublicPage title={COPY[purpose].title} intro={COPY[purpose].intro}>
      {token === null ? <Loading label="Checking your link" />
        : token === "" ? <DeadLink description="Part of the link is missing. Open it again from the message you received, or ask your school admin for a new one." />
        : <OpenLink key={token} token={token} purpose={purpose} />}
    </PublicPage>
  );
}
