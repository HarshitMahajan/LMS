"use client";

import { Button } from "@/components/base/buttons/button";
import { PageHeader } from "@/components/shell/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { Empty, ErrorState, Loading, StaleBanner } from "@/components/ui/states";
import type { TutorMessage } from "@/domain/contracts";
import { api } from "@/lib/api";
import { formatDateTime, PHASE_LABEL } from "@/lib/format";
import { useQuery } from "@/lib/use-query";
import { FlagQueue } from "./flags";
import { MathText } from "../student/math-text";
import { OpenAssignmentsCard } from "./open-assignments";
import { AccommodationsCard, ChecksCard, PathCard, PlacementCard, RecentAnswersCard, SkillsCard, TimelineCard } from "./learner-evidence";
import { assignPath, classPath, PresenceBadge, summaryPath, useClassName } from "./shared";

function Transcript({ messages }: { messages: TutorMessage[] }) {
  return (
    <Card>
      <CardHeader title="Lesson chat" description="Read only. Lesson-bound tutor messages you are permitted to see." />
      {messages.length === 0 ? (
        <Empty title="No lesson chat to show" />
      ) : (
        <ol className="max-h-120 divide-y divide-secondary overflow-y-auto outline-brand focus-visible:outline-2" tabIndex={0} aria-label="Lesson chat messages">
          {messages.map((m) => (
            <li key={m.id} className="px-4 py-3 text-sm md:px-6">
              <p className="font-semibold text-primary">
                {m.role === "student" ? "Student" : m.source === "safety" ? "Safety message" : "Tutor"}
                <time dateTime={m.at} className="ml-2 font-normal text-tertiary">{formatDateTime(m.at)}</time>
              </p>
              <p className="mt-0.5 break-words whitespace-pre-wrap text-secondary"><MathText text={m.text} /></p>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

export function LearnerDetailView({ classId, studentId }: { classId: string; studentId: string }) {
  const className = useClassName(classId);
  const { data, error, stale, refetch } = useQuery(`learner:${classId}:${studentId}`, () => api.learner(classId, studentId), {
    intervalMs: 15_000,
    streamUrl: api.classStreamUrl(classId),
  });
  if (!data) return error ? <ErrorState error={error} onRetry={refetch} /> : <Loading label="Loading learner" />;

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Classes", href: "/teacher" }, { label: className, href: classPath(classId) }, { label: data.student.name }]}
        title={data.student.name}
        description={[
          data.student.grade ? `Grade ${data.student.grade}` : null,
          data.currentPhase ? `Current phase: ${PHASE_LABEL[data.currentPhase]}` : "No open session",
        ].filter(Boolean).join(" · ")}
        actions={
          <>
            <Button color="secondary" href={summaryPath(classId, studentId)}>Printable summary</Button>
            <Button href={assignPath(classId, { studentIds: [studentId] })}>Assign work</Button>
          </>
        }
      />
      <StaleBanner show={stale} />
      <div><PresenceBadge presence={data.presence} /></div>
      <FlagQueue classId={classId} flags={data.flags} title="Flags" showStudent={false} onChanged={refetch} />
      <PathCard learner={data} />
      <OpenAssignmentsCard classId={classId} rows={data.assignments ?? []} showStudents={false} onChanged={refetch} />
      <PlacementCard learner={data} classId={classId} />
      <SkillsCard learner={data} />
      <ChecksCard checks={data.checks ?? []} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <TimelineCard entries={data.timeline} />
        <div className="flex min-w-0 flex-col gap-6">
          <RecentAnswersCard answers={data.recentAnswers ?? []} />
          <Transcript messages={data.transcript} />
          <AccommodationsCard items={data.accommodations} />
        </div>
      </div>
    </>
  );
}
