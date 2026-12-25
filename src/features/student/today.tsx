"use client";

import type { FC } from "react";
import { ArrowRight, BookOpen01, CheckCircle, ClipboardCheck, Compass03, Inbox01, PlayCircle, RefreshCw01, Trophy01 } from "@untitledui/icons";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { FeaturedIcon } from "@/components/foundations/featured-icon/featured-icon";
import { PageHeader } from "@/components/shell/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Empty, ErrorState, Loading, StaleBanner } from "@/components/ui/states";
import type { SkillRef, Today } from "@/domain/contracts";
import { api } from "@/lib/api";
import { PHASE_LABEL } from "@/lib/format";
import { useQuery } from "@/lib/use-query";
import { formatDay } from "./dates";

/** Compared by calendar day on the student's device. */
const isPast = (day: string) => day.slice(0, 10) < new Date().toLocaleDateString("en-CA");

const STATE: Record<Today["state"], { title: string; icon: FC<{ className?: string }> }> = {
  no_assignment: { title: "Nothing assigned yet", icon: Inbox01 },
  placement_new: { title: "Find your starting point", icon: Compass03 },
  resume: { title: "Pick up where you left off", icon: PlayCircle },
  ready_for_check: { title: "You're ready to check this skill", icon: ClipboardCheck },
  corrective: { title: "Practice this once more", icon: RefreshCw01 },
  result: { title: "Your result is ready", icon: Trophy01 },
  retention_due: { title: "Time for a quick review", icon: BookOpen01 },
  all_done: { title: "You're done for now", icon: CheckCircle },
};

export function TodayScreen() {
  const { data, error, loading, stale, refetch } = useQuery("today", api.today);

  return (
    <>
      <PageHeader title="Today" description="Your next step in math." />
      {loading && <Loading label="Loading your next step" />}
      {!data && error && <ErrorState error={error} onRetry={refetch} />}
      {data && (
        <>
          <StaleBanner show={stale} />
          <NextAction today={data} onRefresh={() => void refetch()} />
          {data.goalSkill && data.skill && data.goalSkill.id !== data.skill.id && (
            <GoalPath goal={data.goalSkill} current={data.skill} queued={data.queuedPrerequisite} />
          )}
          <div>
            <Button color="link-color" href="/learn/progress" iconTrailing={ArrowRight}>See my progress</Button>
          </div>
        </>
      )}
    </>
  );
}

function NextAction({ today, onRefresh }: { today: Today; onRefresh: () => void }) {
  const { title, icon } = STATE[today.state];

  if (today.state === "no_assignment" || today.state === "all_done") {
    return (
      <Card>
        <Empty icon={icon} title={title} description={today.reason} action={<Button color="secondary" onClick={onRefresh}>Check again</Button>} />
      </Card>
    );
  }

  return (
    <Card>
      <CardBody className="flex flex-col gap-5 md:py-8">
        <FeaturedIcon icon={icon} color="brand" theme="light" size="lg" />
        <div className="flex flex-col gap-2">
          <h2 className="text-xl font-semibold text-primary">{title}</h2>
          {today.skill && <p className="text-lg font-medium text-secondary">{today.skill.title}</p>}
          <p className="max-w-2xl text-md text-tertiary">{today.reason}</p>
        </div>
        <ul className="flex flex-wrap gap-2" aria-label="Details">
          {today.phase && <li><Badge type="color" color="brand">{today.phase === "placement" ? "Starting questions" : PHASE_LABEL[today.phase]}</Badge></li>}
          {today.skill && <li><Badge type="color" color="gray">{`Grade ${today.skill.grade} · ${today.skill.standard}`}</Badge></li>}
          {today.dueDate && <li><Badge type="color" color={isPast(today.dueDate) ? "warning" : "gray"}>{`${isPast(today.dueDate) ? "Was due" : "Due"} ${formatDay(today.dueDate)}`}</Badge></li>}
        </ul>
        {today.sessionId && (
          <div>
            <Button size="xl" href={`/learn/sessions/${encodeURIComponent(today.sessionId)}`} iconTrailing={ArrowRight}>
              {today.actionLabel ?? "Continue"}
            </Button>
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function GoalPath({ goal, current, queued }: { goal: SkillRef; current: SkillRef; queued: boolean }) {
  return (
    <Card>
      <CardHeader
        title={queued ? "Why this comes before your goal" : "Your goal"}
        description={
          queued
            ? `“${goal.title}” builds on “${current.title}”. You'll work on this first, then come back to your goal.`
            : `You're working toward “${goal.title}”.`
        }
      />
      <CardBody>
        <ol className="flex flex-col gap-3 sm:flex-row sm:items-stretch">
          {[{ skill: current, label: "Now" }, { skill: goal, label: queued ? "Next: your goal" : "Goal" }].map(({ skill, label }, i) => (
            <li key={skill.id} className="flex flex-1 items-center gap-3">
              {i > 0 && <ArrowRight className="hidden size-5 shrink-0 text-fg-quaternary sm:block" aria-hidden="true" />}
              <div className="h-full flex-1 rounded-lg p-4 ring-1 ring-secondary ring-inset">
                <p className="text-sm font-semibold text-brand-secondary">{label}</p>
                <p className="mt-1 text-md font-medium text-primary">{skill.title}</p>
                <p className="text-sm text-tertiary">{`Grade ${skill.grade} · ${skill.standard}`}</p>
              </div>
            </li>
          ))}
        </ol>
      </CardBody>
    </Card>
  );
}
