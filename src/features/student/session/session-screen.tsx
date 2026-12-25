"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { PageHeader } from "@/components/shell/page-header";
import { Card, CardBody } from "@/components/ui/card";
import { Empty, ErrorState, Loading, StaleBanner } from "@/components/ui/states";
import type { Session } from "@/domain/contracts";
import { wantsLargeText } from "@/domain/rules/accommodations";
import { api } from "@/lib/api";
import { PHASE_LABEL } from "@/lib/format";
import { useQuery } from "@/lib/use-query";
import { cx } from "@/utils/cx";
import { Assessment } from "./assessment";
import { useHeartbeat, useOnline, useSender, type Sender } from "./hooks";
import { FocusHeading, LessonCards, Notice, OfflineNotice, SendStatus } from "./parts";
import { Placement } from "./placement";
import { Practice } from "./practice";
import { ResultView } from "./result";

export function SessionScreen({ id }: { id: string }) {
  const router = useRouter();
  const online = useOnline();
  const { data: session, error, loading, stale, refetch, setData } = useQuery(`session:${id}`, () => api.session(id));
  const advancer = useSender(refetch);
  useHeartbeat(id, !!session && session.phase !== "complete");

  /** Stores an updated session, following the server to a new one when the next step lives elsewhere. */
  const onSession = useCallback((next: Session) => {
    if (next.id !== id) router.push(`/learn/sessions/${encodeURIComponent(next.id)}`);
    else setData(next);
  }, [id, router, setData]);

  const advance = async () => {
    const next = await advancer.run("advance", () => api.advance(id));
    if (next) onSession(next);
  };

  const phase = session?.probe && session.phase === "placement" ? "Quick readiness questions" : session && PHASE_LABEL[session.phase];

  return (
    <>
      <PageHeader
        title={session ? session.skill?.title ?? phase : "Session"}
        description={session ? [session.skill && phase, session.objective].filter(Boolean).join(" · ") : undefined}
        breadcrumbs={[{ label: "Today", href: "/learn" }, { label: phase ?? "Session" }]}
      />
      <OfflineNotice online={online} />
      {loading && <Loading label="Loading your session" />}
      {!session && error && <ErrorState error={error} onRetry={refetch} />}
      {session && (
        <>
          <StaleBanner show={stale && online} />
          {/* Zoom scales text, controls and spacing together, so the layout still reflows on a phone. */}
          <div className={cx("flex flex-col gap-6", wantsLargeText(session.accommodations ?? []) && "[zoom:1.25]")}>
            <Phase session={session} onSession={onSession} reload={refetch} advance={() => void advance()} advancer={advancer} />
          </div>
        </>
      )}
    </>
  );
}

function Phase({ session, onSession, reload, advance, advancer }: {
  session: Session; onSession: (s: Session) => void; reload: () => Promise<void>; advance: () => void; advancer: Sender;
}) {
  const status = <SendStatus sender={advancer} pendingLabel="Loading the next step…" />;
  const pending = !!advancer.pending;

  switch (session.phase) {
    case "placement":
      return <Placement session={session} onSession={onSession} reload={reload} />;
    case "instruction":
      return (
        <>
          <FocusHeading className="text-xl font-semibold text-primary">Learn it first</FocusHeading>
          {session.lesson ? <LessonCards lesson={session.lesson} /> : <Notice>This skill has no lesson text. You can go straight to practice.</Notice>}
          {status}
          <div><Button size="lg" iconTrailing={ArrowRight} isLoading={pending} showTextWhileLoading onClick={advance}>Start practice</Button></div>
        </>
      );
    case "practice":
      return (
        <Practice session={session} onSession={onSession} reload={reload} onStartCheck={advance} advancePending={pending} advanceStatus={status} />
      );
    case "check":
    case "retention":
      return <Assessment session={session} onSession={onSession} reload={reload} />;
    case "result":
      return session.result ? (
        <ResultView result={session.result} onContinue={advance} status={status} pending={pending} />
      ) : (
        <Card><Empty title="Your result isn't ready yet" action={<Button onClick={() => void reload()}>Check again</Button>} /></Card>
      );
    case "corrective":
      return (
        <>
          <Card>
            <CardBody className="flex flex-col gap-3">
              <FocusHeading className="text-xl font-semibold text-primary">Practice this once more</FocusHeading>
              <p className="max-w-2xl text-md text-tertiary">
                Your earlier work is still saved. Read the idea again, practice with help, then try a check with new questions.
              </p>
            </CardBody>
          </Card>
          {session.lesson && <LessonCards lesson={session.lesson} />}
          {status}
          <div><Button size="lg" iconTrailing={ArrowRight} isLoading={pending} showTextWhileLoading onClick={advance}>Start corrective practice</Button></div>
        </>
      );
    case "complete":
      return (
        <Card>
          <CardBody className="flex flex-col items-center gap-4 py-12 text-center">
            <CheckCircle className="size-10 text-fg-success-primary" aria-hidden="true" />
            <FocusHeading className="text-xl font-semibold text-primary">This step is complete</FocusHeading>
            <p className="max-w-md text-md text-tertiary">{session.result?.detail ?? "Your work is saved. You can take a break."}</p>
            <div className="flex flex-wrap justify-center gap-3">
              <Button href="/learn">Back to Today</Button>
              <Button color="secondary" href="/learn/progress">See my progress</Button>
            </div>
          </CardBody>
        </Card>
      );
  }
}
