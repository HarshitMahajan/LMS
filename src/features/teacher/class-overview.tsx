"use client";

import { Button } from "@/components/base/buttons/button";
import { PageHeader } from "@/components/shell/page-header";
import { Card, Stat } from "@/components/ui/card";
import { Empty, ErrorState, Loading, StaleBanner } from "@/components/ui/states";
import { SignInCards } from "@/features/admin/sign-in-cards";
import { formatDateTime, PRESENCE_LABEL } from "@/lib/format";
import { FlagQueue } from "./flags";
import { RosterTable } from "./roster-table";
import { assignPath, classPath, useClassDetail } from "./shared";

export function ClassOverview({ classId }: { classId: string }) {
  const { data, error, stale, refetch } = useClassDetail(classId);
  if (!data) return error ? <ErrorState error={error} onRetry={refetch} /> : <Loading label="Loading class" />;
  const counts = [
    [PRESENCE_LABEL.working, data.counts.working], [PRESENCE_LABEL.idle, data.counts.idle],
    [PRESENCE_LABEL.offline, data.counts.offline], [PRESENCE_LABEL.not_started, data.counts.notStarted],
  ] as const;

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Classes", href: "/teacher" }, { label: data.name }]}
        title={data.name}
        description={`Grade ${data.grade} · ${data.period} · Updated ${formatDateTime(data.generatedAt)}`}
        actions={
          <>
            <Button color="secondary" href={`${classPath(classId)}/groups`}>Suggested groups</Button>
            <Button color="secondary" href={`${classPath(classId)}/reports`}>Reports</Button>
            {data.roster.length > 0 && <SignInCards classId={classId} className={data.name} />}
            <Button href={assignPath(classId)}>Assign work</Button>
          </>
        }
      />
      <StaleBanner show={stale} />
      {data.roster.length === 0 ? (
        <Card><Empty title="No students in this class" description="Your school administrator manages rosters. Students appear here once they are added." /></Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {counts.map(([label, value]) => <Stat key={label} label={label} value={value} hint={`of ${data.roster.length} students`} />)}
          </div>
          <FlagQueue classId={classId} flags={data.flags} title="Needs attention" showStudent onChanged={refetch} />
          <RosterTable classId={classId} rows={data.roster} />
        </>
      )}
    </>
  );
}
