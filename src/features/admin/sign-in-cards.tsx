"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { Printer } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { Modal } from "@/components/ui/overlay";
import type { SignInCards as Cards } from "@/domain/contracts";
import { api } from "@/lib/api";
import { Failure, useAction } from "./parts";

function Sheet({ data }: { data: Cards }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 print:grid-cols-2">
      {data.cards.map((card) => (
        <li key={card.studentId} className="break-inside-avoid rounded-lg border border-secondary p-4">
          <p className="text-md font-semibold break-words text-primary">{card.name}</p>
          <p className="text-sm text-tertiary">{data.schoolName} · {data.className}</p>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm text-secondary">
            <dt>Go to</dt><dd className="break-all">{window.location.host}/sign-in</dd>
            <dt>Class code</dt><dd className="font-mono font-semibold text-primary">{data.joinCode ?? "Ask your teacher"}</dd>
            <dt>Student ID</dt><dd className="font-mono font-semibold break-all text-primary">{card.externalId ?? "Ask your teacher"}</dd>
            <dt>PIN</dt><dd className="font-mono text-md font-semibold tracking-widest text-primary">{card.pin}</dd>
          </dl>
        </li>
      ))}
    </ul>
  );
}

/**
 * Button that issues new PINs for a class and shows a printable sheet once.
 * Works for school admins and for teachers of the class. `withPin` is how many students have a PIN now, if known.
 */
export function SignInCards({ classId, className, withPin, onIssued }: { classId: string; className: string; withPin?: number; onIssued?: () => void }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<Cards | null>(null);
  const [printed, setPrinted] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const { busy, failure, run, clear } = useAction();

  function close() {
    setOpen(false);
    setData(null);
    setPrinted(false);
    setLeaving(false);
  }
  /** The PINs cannot be shown again, so an unprinted sheet asks before it closes. */
  function requestClose() {
    if (busy) return;
    if (data && !printed) setLeaving(true);
    else close();
  }

  return (
    <>
      <Button color="secondary" iconLeading={Printer} aria-label={`Sign-in cards for ${className}`} onClick={() => { clear(); setOpen(true); }}>Sign-in cards</Button>
      <Modal
        isOpen={open}
        onOpenChange={(next) => !next && requestClose()}
        title={data ? `Sign-in cards for ${className}` : "Issue new PINs?"}
        description={data ? `${data.cards.length} students. Shown once.` : className}
        footer={data ? (
          leaving ? (
            <>
              <Button color="secondary" onClick={() => setLeaving(false)}>Keep open</Button>
              <Button color="primary-destructive" onClick={close}>Close without printing</Button>
            </>
          ) : (
            <>
              <Button color="secondary" onClick={requestClose}>Close</Button>
              <Button iconLeading={Printer} onClick={() => { window.print(); setPrinted(true); }}>Print</Button>
            </>
          )
        ) : (
          <>
            <Button color="secondary" onClick={requestClose} isDisabled={busy}>Cancel</Button>
            <Button isLoading={busy} showTextWhileLoading onClick={() => run(async () => { setData(await api.signInCards(classId)); onIssued?.(); })}>Issue PINs and show cards</Button>
          </>
        )}
      >
        {data ? (
          <div className="flex flex-col gap-4">
            <p role={leaving ? "alert" : undefined} className={leaving ? "text-sm font-medium text-error-primary" : "text-sm text-tertiary"}>
              {leaving ? "These PINs cannot be shown again. If you close now, you will need to issue new ones." : "Print this now, cut out the cards, and hand each one to the student privately."}
            </p>
            <Sheet data={data} />
          </div>
        ) : (
          <div className="flex flex-col gap-3 text-sm text-secondary">
            <p className="font-medium text-warning-primary">
              Every student in this class gets a new PIN. {withPin === 0 ? "Nobody has one yet." : "Existing PINs stop working immediately, and signed-in students are signed out."}
            </p>
            <p>To replace one student&apos;s PIN, a school admin can do that from People.</p>
            <Failure>{failure}</Failure>
          </div>
        )}
      </Modal>
      {data && createPortal(
        <div id="sign-in-sheet" className="hidden bg-primary p-4 print:block">
          <style>{"@media print { body > *:not(#sign-in-sheet) { display: none !important; } }"}</style>
          <Sheet data={data} />
        </div>,
        document.body,
      )}
    </>
  );
}
