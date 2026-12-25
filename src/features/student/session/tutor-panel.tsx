"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Lightbulb02, MessageChatCircle, Send01 } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { TextArea } from "@/components/base/textarea/textarea";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import type { Session, TutorBody, TutorMessage } from "@/domain/contracts";
import { api } from "@/lib/api";
import { cx } from "@/utils/cx";
import { MathText } from "../math-text";
import { useSender } from "./hooks";
import { Notice, SendStatus } from "./parts";

export function TutorPanel({ session, onSession, reload }: { session: Session; onSession: (s: Session) => void; reload: () => Promise<void> }) {
  const sender = useSender(reload);
  const [draft, setDraft] = useState("");
  /** True after a typed message was answered with a prepared hint instead of a reply. */
  const [fallback, setFallback] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  const messages = session.transcript.length;

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages]);

  const ask = async (intent: TutorBody["intent"], message?: string) => {
    setFallback(false);
    const next = await sender.run(`${intent}:${session.item?.id}:${message ?? ""}`, (requestId) =>
      api.tutor(session.id, { requestId, intent, message }),
    );
    if (!next) return;
    onSession(next);
    if (intent === "message") {
      setDraft("");
      setFallback(next.transcript.at(-1)?.source === "authored");
    }
  };
  const send = (event: FormEvent) => {
    event.preventDefault();
    const message = draft.trim();
    if (message) void ask("message", message);
  };

  return (
    <Card>
      <CardHeader title="Help with this question" description="Hints and examples for this lesson only." />
      <CardBody className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-3">
          <Button color="secondary" iconLeading={Lightbulb02} isDisabled={!!sender.pending} onClick={() => void ask("hint")}>Get a hint</Button>
          <Button color="secondary" iconLeading={MessageChatCircle} isDisabled={!!sender.pending} onClick={() => void ask("example")}>
            Show a different example
          </Button>
        </div>

        {/* Always mounted so that new replies are announced. */}
        <div
          ref={log}
          role="log"
          aria-label="Tutor conversation"
          tabIndex={messages > 0 ? 0 : -1}
          className="max-h-80 overflow-y-auto rounded-lg outline-brand empty:hidden focus-visible:outline-2"
        >
          {messages > 0 && (
            <ol className="flex flex-col gap-3">
              {session.transcript.map((m) => <Message key={m.id} message={m} />)}
            </ol>
          )}
        </div>
        {fallback && (
          <Notice role="status">This is a prepared hint, not a reply to your exact message.</Notice>
        )}
        <SendStatus sender={sender} pendingLabel="The tutor is getting a reply…" />

        <form onSubmit={send} className="flex flex-col items-start gap-3">
          <TextArea
            label="Message the tutor"
            placeholder="Say what part is confusing"
            rows={2}
            maxLength={500}
            value={draft}
            onChange={setDraft}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                (event.target as HTMLTextAreaElement).form?.requestSubmit();
              }
            }}
            hint="Enter sends. Shift and Enter adds a line."
          />
          <Button type="submit" color="secondary" iconLeading={Send01} isDisabled={!draft.trim() || !!sender.pending}>Send message</Button>
        </form>

        <p className="text-sm text-tertiary">
          Your teacher can read these messages. Don&apos;t share personal details. If you feel unsafe, or someone is hurting you or you might hurt
          yourself, tell a trusted adult right now. In the U.S. you can call or text 988, or call 911 in an emergency.
        </p>
      </CardBody>
    </Card>
  );
}

function Message({ message }: { message: TutorMessage }) {
  const safety = message.source === "safety";
  const author = message.role === "student" ? "You" : safety ? "Safety message" : message.source === "authored" ? "Prepared hint" : "AI tutor";
  return (
    <li
      className={cx(
        "max-w-[90%] rounded-lg px-3 py-2 text-sm",
        message.role === "student" ? "self-end bg-secondary" : "self-start ring-1 ring-secondary ring-inset",
        safety && "bg-warning-primary ring-0",
      )}
    >
      <p className={cx("font-semibold", safety ? "text-warning-primary" : "text-secondary")}>{author}</p>
      <p className="break-words whitespace-pre-wrap text-primary"><MathText text={message.text} /></p>
    </li>
  );
}
