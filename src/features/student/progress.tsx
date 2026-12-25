"use client";

import type { FC } from "react";
import { AlertCircle, CheckCircle, Circle, ClockRewind, PlayCircle, ShieldTick } from "@untitledui/icons";
import { BadgeWithIcon } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { PageHeader } from "@/components/shell/page-header";
import { Card, CardBody, CardHeader, Stat } from "@/components/ui/card";
import { Empty, ErrorState, Loading, StaleBanner } from "@/components/ui/states";
import type { Progress, SkillProgress } from "@/domain/contracts";
import type { SkillStatus } from "@/domain/enums";
import { api } from "@/lib/api";
import { formatDateTime, SKILL_STATUS_LABEL } from "@/lib/format";
import { useQuery } from "@/lib/use-query";
import { cx } from "@/utils/cx";
import { byStrand, skillFacts } from "./skill-groups";

const STATUS: Record<SkillStatus, { color: "gray" | "brand" | "success" | "warning"; icon: FC<{ className?: string }> }> = {
  not_started: { color: "gray", icon: Circle },
  in_progress: { color: "brand", icon: PlayCircle },
  validated: { color: "success", icon: CheckCircle },
  retained: { color: "success", icon: ShieldTick },
  review_due: { color: "warning", icon: AlertCircle },
};

export function ProgressScreen() {
  const { data, error, loading, stale, refetch } = useQuery("progress", api.progress);

  return (
    <>
      <PageHeader title="My progress" description="The skills on your path and what you've done." />
      {loading && <Loading label="Loading your progress" />}
      {!data && error && <ErrorState error={error} onRetry={refetch} />}
      {data && (
        <>
          <StaleBanner show={stale} />
          <ProgressBody progress={data} />
        </>
      )}
    </>
  );
}

function ProgressBody({ progress }: { progress: Progress }) {
  const titles = new Map(progress.skills.map((s) => [s.skill.id, s.skill.title]));
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Stat label="Skills shown on your own" value={progress.validatedCount} hint={`of ${progress.skills.length} on your path`} />
        <Stat label="Active minutes this week" value={progress.activeMinutesThisWeek} />
      </div>
      {progress.skills.length === 0 ? (
        <Card><Empty title="No skills on your path yet" description="They appear here after your teacher assigns work." /></Card>
      ) : (
        byStrand(progress.skills, (row) => row.skill.strand).map((group) => <StrandCard key={group.strand} title={group.label} rows={group.rows} titles={titles} />)
      )}
      <Card>
        <CardHeader title="History" />
        {progress.history.length === 0 ? (
          <Empty
            icon={ClockRewind}
            title="Nothing here yet"
            description="Checks and lessons you finish are listed here."
            action={<Button href="/learn">Go to Today</Button>}
          />
        ) : (
          <ul className="divide-y divide-secondary">
            {progress.history.map((entry) => (
              <li key={entry.id} className="flex flex-col gap-1 px-4 py-4 sm:flex-row sm:justify-between sm:gap-4 md:px-6">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-primary">{entry.label}</p>
                  <p className="text-sm text-tertiary">{entry.detail}</p>
                </div>
                <time dateTime={entry.at} className="shrink-0 text-sm text-tertiary">{formatDateTime(entry.at)}</time>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

function StrandCard({ title, rows, titles }: { title: string; rows: SkillProgress[]; titles: Map<string, string> }) {
  const started = rows.filter((row) => row.status !== "not_started");
  const later = rows.filter((row) => row.status === "not_started");
  const shown = rows.filter((row) => row.validatedAt).length;
  return (
    <Card>
      <CardHeader title={title} description={`${shown} of ${rows.length} skills shown on your own`} />
      {started.length > 0 && <ol className="divide-y divide-secondary">{started.map((row) => <SkillRow key={row.skill.id} row={row} titles={titles} />)}</ol>}
      {later.length > 0 && (
        <details className={cx("group", started.length > 0 && "border-t border-secondary")}>
          <summary className="cursor-pointer rounded-xl px-4 py-4 text-sm font-semibold text-secondary outline-brand focus-visible:outline-2 md:px-6">
            {`${later.length} ${later.length === 1 ? "skill" : "skills"} not started yet`}
          </summary>
          <ol className="divide-y divide-secondary border-t border-secondary">
            {later.map((row) => <SkillRow key={row.skill.id} row={row} titles={titles} />)}
          </ol>
        </details>
      )}
    </Card>
  );
}

function SkillRow({ row, titles }: { row: SkillProgress; titles: Map<string, string> }) {
  const { color, icon } = STATUS[row.status];
  const facts = skillFacts(row);
  return (
    <li>
      <CardBody className="flex flex-col gap-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-md font-semibold text-primary">{row.skill.title}</h3>
            <p className="text-sm text-tertiary">{`Grade ${row.skill.grade} · ${row.skill.standard}`}</p>
          </div>
          <BadgeWithIcon type="pill-color" color={color} iconLeading={icon}>{SKILL_STATUS_LABEL[row.status]}</BadgeWithIcon>
        </div>
        <p className="text-sm text-tertiary">
          <span className="font-medium text-secondary">Needs first: </span>
          {row.prerequisites.length ? row.prerequisites.map((id) => titles.get(id) ?? "An earlier skill").join(", ") : "Nothing. You can start here."}
        </p>
        {facts.length > 0 && <p className="text-sm text-tertiary">{facts.join(" · ")}</p>}
      </CardBody>
    </li>
  );
}
