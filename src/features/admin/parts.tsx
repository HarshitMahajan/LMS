"use client";

import { useState } from "react";
import { Copy01 } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { Modal } from "@/components/ui/overlay";
import type { AccessLink } from "@/domain/contracts";
import { formatDateTime } from "@/lib/format";

/** One request at a time, with its error kept until the next try. `run` resolves to whether it worked. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  async function run(job: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    setFailure("");
    try {
      await job();
      return true;
    } catch (e) {
      setFailure(e instanceof Error ? e.message : "The request failed.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, failure, run, clear: () => setFailure("") };
}

/** Always mounted, so screen readers announce the text when it changes. */
export const Success = ({ children }: { children: string }) => (
  <p role="status" className={children ? "rounded-lg bg-success-primary px-4 py-3 text-sm font-medium text-success-primary" : "sr-only"}>{children}</p>
);
export const Failure = ({ children }: { children: string }) =>
  children ? <p role="alert" className="text-sm font-medium text-error-primary">{children}</p> : null;

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <span className="flex items-center gap-3">
      <Button color="secondary" iconLeading={Copy01} onClick={() => void navigator.clipboard.writeText(text).then(() => setState("copied"), () => setState("failed"))}>{label}</Button>
      <span role="status" className="text-sm text-tertiary">{state === "copied" ? "Copied" : state === "failed" ? "Copying was blocked. Select the text instead." : ""}</span>
    </span>
  );
}

/** Shows an invite or reset link once. */
export function LinkDialog({ link, onClose }: { link: AccessLink; onClose: () => void }) {
  const url = new URL(link.url, window.location.origin).toString();
  return (
    <Modal
      isOpen
      onOpenChange={(open) => !open && onClose()}
      title={link.purpose === "invite" ? `Invite link for ${link.name}` : `Reset link for ${link.name}`}
      footer={<Button onClick={onClose}>Done</Button>}
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-secondary">
          {link.emailed ? `Sent to ${link.email}. You can also share the link yourself.`
            : link.emailConfigured ? `The email to ${link.email} could not be sent. Copy the link and share it yourself.`
              : `Not emailed: email is not set up for this workspace. Copy the link and share it with ${link.email}.`}
        </p>
        <p className="rounded-lg bg-secondary px-3 py-2 font-mono text-sm break-all text-primary select-all">{url}</p>
        <CopyButton text={url} label="Copy link" />
        <p className="text-sm text-tertiary">Works once, until {formatDateTime(link.expiresAt)}. It is not shown again after you close this. Anyone with the link can set the password, so share it privately.</p>
      </div>
    </Modal>
  );
}

/** First validation message for one field of a form. */
export const issueFor = (error: { issues: { path: PropertyKey[]; message: string }[] }, field: string) => error.issues.find((i) => i.path[0] === field)?.message;
