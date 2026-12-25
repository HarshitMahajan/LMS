"use client";

import { useState } from "react";
import { Printer } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { PageHeader } from "@/components/shell/page-header";
import { ErrorState, Loading, StaleBanner } from "@/components/ui/states";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useQuery } from "@/lib/use-query";
import { AccommodationsCard, ChecksCard, PathCard, PlacementCard, SkillsCard, TimelineCard } from "./learner-evidence";
import { classPath, learnerPath, PrintLayout, useClassName } from "./shared";

/** The server sends this view without flags, lesson chat, staff notes or override reasons, and logs that it was opened. */
export function LearnerSummary({ classId, studentId }: { classId: string; studentId: string }) {
  const className = useClassName(classId);
  const { data, error, stale, refetch } = useQuery(`summary:${classId}:${studentId}`, () => api.learnerSummary(classId, studentId));
  const [preparedAt] = useState(() => new Date().toISOString());
  if (!data) return error ? <ErrorState error={error} onRetry={refetch} /> : <Loading label="Loading summary" />;

  return (
    <>
      <PageHeader
        breadcrumbs={[
          { label: "Classes", href: "/teacher" },
          { label: className, href: classPath(classId) },
          { label: "Reports", href: `${classPath(classId)}/reports` },
          { label: data.student.name, href: learnerPath(classId, studentId) },
          { label: "Summary" },
        ]}
        title={`Learner summary: ${data.student.name}`}
        description={[className, data.student.grade ? `Grade ${data.student.grade}` : null, `Prepared ${formatDateTime(preparedAt)}`].filter(Boolean).join(" · ")}
        actions={<Button iconLeading={Printer} onClick={() => window.print()}>Print</Button>}
      />
      <PrintLayout />
      <StaleBanner show={stale} />
      <PathCard learner={data} />
      <PlacementCard learner={data} />
      <SkillsCard learner={data} />
      <ChecksCard checks={data.checks ?? []} />
      <TimelineCard title="Recent activity" entries={[...data.timeline].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 10)} />
      <AccommodationsCard items={data.accommodations} />
      <p className="text-sm text-tertiary">Contains student information. Share only with people authorized to see it.</p>
    </>
  );
}
