"use client";

import { useState } from "react";
import { Button } from "@/components/base/buttons/button";
import { Modal } from "@/components/ui/overlay";
import { Alert } from "@/features/auth/alert";
import { api } from "@/lib/api";

/** Asks first, then puts the demo school back to its starting state. */
export function ResetDemo({ isOpen, onOpenChange, onDone }: { isOpen: boolean; onOpenChange: (open: boolean) => void; onDone: () => unknown }) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");

  async function reset() {
    setBusy(true);
    setFailure("");
    try {
      await api.resetDemo();
      await onDone();
      onOpenChange(false);
    } catch (e) {
      setFailure(e instanceof Error ? e.message : "Reset failed.");
    }
    setBusy(false);
  }

  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={(open) => !busy && onOpenChange(open)}
      title="Reset demo data?"
      description="Everything changed in this demo returns to its starting state."
      footer={
        <>
          <Button color="secondary" onClick={() => onOpenChange(false)} isDisabled={busy}>Cancel</Button>
          <Button color="primary-destructive" onClick={reset} isLoading={busy} showTextWhileLoading>Reset data</Button>
        </>
      }
    >
      {failure && <Alert>{failure}</Alert>}
      <p className="text-sm text-tertiary">Assignments, answers, imports and requests created during the demo will be removed for everyone using this demo server.</p>
    </Modal>
  );
}
