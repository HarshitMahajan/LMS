"use client";

import { Table } from "@/components/application/table/table";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Empty } from "@/components/ui/states";
import type { LearnerDetail } from "@/domain/contracts";
import { describeAccommodations } from "@/domain/rules/accommodations";
import { formatDate, formatDateTime } from "@/lib/format";
import { MathText } from "../student/math-text";
import { byStrand, strandLabel } from "../student/skill-groups";
import { scoreText } from "../student/speak-math";
import { assignPath, SkillStatusBadge, TextLink } from "./shared";

const CONFIDENCE_LABEL = { high: "High", medium: "Medium", low: "Low", unknown: "Unknown" } as const;

export function PathCard({ learner }: { learner: LearnerDetail }) {
  return (
    <Card>
      <CardHeader title="Current path" />
      <CardBody className="flex flex-col gap-3 text-sm">
        <p className="text-secondary">
          <span className="font-semibold text-primary">Goal: </span>
          {learner.goal ? `${learner.goal.title} (${learner.goal.standard})` : "No goal set"}
        </p>
        <p className="text-secondary">
          <span className="font-semibold text-primary">Why this path: </span>
          {learner.pathReason ?? "No path decision recorded yet."}
        </p>
        {learner.overrideReason && (
          <p className="break-words text-secondary">
            <span className="font-semibold text-primary">Start set by staff: </span>
            {learner.overrideReason}
            <span className="block text-tertiary">Only staff can read this. It is kept apart from scores and grants no mastery.</span>
          </p>
        )}
      </CardBody>
    </Card>
  );
}

/** Pass `classId` to offer the staff override; the printed summary leaves it out. */
export function PlacementCard({ learner, classId }: { learner: LearnerDetail; classId?: string }) {
  return (
    <Card className="overflow-hidden">
      <CardHeader title="Placement by strand" description="Starting estimate only. Strands without enough evidence stay unknown." />
      {learner.placement.length === 0 ? (
        <Empty title="Placement unknown" description="There is no placement evidence for this student yet." />
      ) : (
        <Table aria-label="Placement by strand" size="sm">
          <Table.Header>
            <Table.Head id="strand" label="Strand" isRowHeader />
            <Table.Head id="band" label="Starting band" />
            <Table.Head id="confidence" label="Confidence" />
            <Table.Head id="observations" label="Items observed" />
            <Table.Head id="advice" label="Suggested start" />
          </Table.Header>
          <Table.Body>
            {learner.placement.map((p) => (
              <Table.Row key={strandLabel(p.strand)} id={strandLabel(p.strand)}>
                <Table.Cell className="font-medium text-primary capitalize">{strandLabel(p.strand)}</Table.Cell>
                <Table.Cell>{p.band === null ? "Unknown" : `Band ${p.band}`}</Table.Cell>
                <Table.Cell>{CONFIDENCE_LABEL[p.confidence]}</Table.Cell>
                <Table.Cell className="tabular-nums">{p.observations}</Table.Cell>
                <Table.Cell className="min-w-48">{p.advice ?? "Not enough evidence"}</Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table>
      )}
      {classId && (
        <CardBody className="border-t border-secondary text-sm text-tertiary">
          Know something this estimate doesn&apos;t?{" "}
          <TextLink href={assignPath(classId, { studentIds: [learner.student.id], skillId: learner.goal?.id, startHere: true })}>Choose the starting skill yourself</TextLink>{" "}
          and record why. It does not change this evidence.
        </CardBody>
      )}
    </Card>
  );
}

type SkillRowData = LearnerDetail["skills"][number];

function SkillTable({ rows, label }: { rows: SkillRowData[]; label: string }) {
  return (
    <Table aria-label={label} size="sm">
      <Table.Header>
        <Table.Head id="skill" label="Skill" isRowHeader />
        <Table.Head id="status" label="Status" />
        <Table.Head id="score" label="Last check" />
        <Table.Head id="validated" label="First validated" />
        <Table.Head id="retention" label="Delayed follow-up" />
      </Table.Header>
      <Table.Body>
        {rows.map((s) => (
          <Table.Row key={s.skill.id} id={s.skill.id}>
            <Table.Cell className="min-w-48">
              <p className="font-medium text-primary">{s.skill.title}</p>
              <p>{`Grade ${s.skill.grade} · ${s.skill.standard}`}</p>
            </Table.Cell>
            <Table.Cell className="whitespace-nowrap"><SkillStatusBadge status={s.status} /></Table.Cell>
            <Table.Cell className="whitespace-nowrap">{s.lastScore ? scoreText(s.lastScore) : "No check"}</Table.Cell>
            <Table.Cell className="whitespace-nowrap">{s.validatedAt ? formatDate(s.validatedAt) : "Not yet"}</Table.Cell>
            <Table.Cell className="min-w-40">
              {s.retainedAt ? `Passed ${formatDate(s.retainedAt)}`
                : s.retentionDueAt ? `${formatDate(s.retentionDueAt)}${s.retentionClosesAt ? ` to ${formatDate(s.retentionClosesAt)}` : ""}` : "None scheduled"}
            </Table.Cell>
          </Table.Row>
        ))}
      </Table.Body>
    </Table>
  );
}

/** Grouped by strand. Skills with no evidence are folded away, or listed by name when printing. */
export function SkillsCard({ learner }: { learner: LearnerDetail }) {
  const groups = byStrand(learner.skills, (s) => s.skill.strand);
  return (
    <Card className="overflow-hidden">
      <CardHeader title="Skill evidence" description="Validated and retained come only from independent checks. Follow-ups open 7 to 14 days after validation." />
      {groups.length === 0 && <Empty title="No skill evidence yet" />}
      {groups.map((group) => {
        const started = group.rows.filter((s) => s.status !== "not_started");
        const later = group.rows.filter((s) => s.status === "not_started");
        return (
          <section key={group.strand} aria-label={group.label} className="border-b border-secondary last:border-b-0">
            <h3 className="px-4 pt-4 pb-2 text-sm font-semibold text-primary md:px-6">
              {group.label}
              <span className="ml-2 font-normal text-tertiary">{`${group.rows.filter((s) => s.validatedAt).length} of ${group.rows.length} validated`}</span>
            </h3>
            {started.length > 0 && <SkillTable rows={started} label={`${group.label} skills with evidence`} />}
            {later.length > 0 && (
              <>
                <details className="print:hidden">
                  <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-secondary outline-brand focus-visible:outline-2 focus-visible:-outline-offset-2 md:px-6">
                    {`${later.length} not started`}
                  </summary>
                  <ul className="flex flex-col gap-1 px-4 pb-4 text-sm text-secondary md:px-6">
                    {later.map((s) => <li key={s.skill.id}>{`${s.skill.title} (grade ${s.skill.grade}, ${s.skill.standard})`}</li>)}
                  </ul>
                </details>
                <p className="hidden px-4 pb-4 text-sm text-secondary print:block">{`Not started: ${later.map((s) => s.skill.title).join("; ")}`}</p>
              </>
            )}
          </section>
        );
      })}
    </Card>
  );
}

const OUTCOME_LABEL = {
  validated: "Validated", continue_practice: "More practice", needs_support: "Needs support", retained: "Retained", review_due: "Review due",
} as const;

/** Every independent check and follow-up with the conditions it was taken under. */
export function ChecksCard({ checks }: { checks: NonNullable<LearnerDetail["checks"]> }) {
  return (
    <Card className="overflow-hidden">
      <CardHeader title="Check history" description="Independent checks and delayed follow-ups, newest first. Nothing here is overwritten by later work." />
      {checks.length === 0 ? (
        <Empty title="No checks yet" />
      ) : (
        <Table aria-label="Check history" size="sm">
          <Table.Header>
            <Table.Head id="check" label="Check" isRowHeader />
            <Table.Head id="when" label="Submitted" />
            <Table.Head id="score" label="Score" />
            <Table.Head id="outcome" label="Outcome" />
            <Table.Head id="conditions" label="Accommodations" />
            <Table.Head id="policy" label="Scoring policy" />
          </Table.Header>
          <Table.Body>
            {checks.map((c) => (
              <Table.Row key={c.id} id={c.id}>
                <Table.Cell className="min-w-48">
                  <p className="font-medium text-primary">{c.skillTitle}</p>
                  <p>{[c.kind === "retention" ? "Delayed follow-up" : "Independent check", c.form && `form ${c.form}`, c.standard].filter(Boolean).join(" · ")}</p>
                </Table.Cell>
                <Table.Cell className="whitespace-nowrap">{c.submittedAt ? formatDateTime(c.submittedAt) : "In progress"}</Table.Cell>
                <Table.Cell className="whitespace-nowrap">{c.score === null ? `${c.answered} of ${c.total} answered` : `${c.score} of ${c.total}`}</Table.Cell>
                <Table.Cell className="whitespace-nowrap">{c.outcome ? OUTCOME_LABEL[c.outcome] : "Not scored yet"}</Table.Cell>
                <Table.Cell className="min-w-40">{c.accommodations.length ? c.accommodations.join(", ") : "None"}</Table.Cell>
                <Table.Cell className="whitespace-nowrap">{c.policyVersion}</Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table>
      )}
    </Card>
  );
}

export function RecentAnswersCard({ answers }: { answers: NonNullable<LearnerDetail["recentAnswers"]> }) {
  return (
    <Card>
      <CardHeader title="Recent practice answers" description="Guided practice only. These never count toward a score." />
      {answers.length === 0 ? (
        <Empty title="No practice answers yet" />
      ) : (
        <ol className="max-h-120 divide-y divide-secondary overflow-y-auto outline-brand focus-visible:outline-2" tabIndex={0} aria-label="Recent practice answers">
          {answers.map((a) => (
            <li key={a.id} className="px-4 py-3 text-sm md:px-6">
              <p className="font-medium text-primary"><MathText text={a.prompt} /></p>
              <p className="text-secondary">
                <span className="font-semibold">{a.correct ? "Correct" : "Not correct"}</span>: <MathText text={a.answer} />
              </p>
              {a.mistake && <p className="text-secondary">{`Likely mistake: ${a.mistake}`}</p>}
              <p className="text-tertiary">{a.skillTitle} · <time dateTime={a.at}>{formatDateTime(a.at)}</time></p>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

export function TimelineCard({ entries, title = "Timeline" }: { entries: LearnerDetail["timeline"]; title?: string }) {
  const sorted = [...entries].sort((a, b) => b.at.localeCompare(a.at));
  return (
    <Card>
      <CardHeader title={title} />
      {sorted.length === 0 ? (
        <Empty title="No activity yet" />
      ) : (
        <ol className="divide-y divide-secondary">
          {sorted.map((e) => (
            <li key={e.id} className="px-4 py-3 text-sm md:px-6 print:break-inside-avoid">
              <p className="font-medium text-primary">{e.label}</p>
              <p className="break-words text-secondary">{e.detail}</p>
              <time dateTime={e.at} className="text-tertiary">{formatDateTime(e.at)}</time>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

const DELIVERY = { app: "Applied in the app", built_in: "Already the case for everyone", staff: "Provided by staff" } as const;

export function AccommodationsCard({ items }: { items: string[] }) {
  return (
    <Card>
      <CardHeader title="Accommodations" description="Recorded by the school. Each check keeps the ones in place when it started." />
      {items.length === 0 ? (
        <CardBody><p className="text-sm text-tertiary">None recorded.</p></CardBody>
      ) : (
        <ul className="divide-y divide-secondary">
          {describeAccommodations(items).map((a) => (
            <li key={a.label} className="px-4 py-3 text-sm md:px-6">
              <p className="font-medium text-primary">{a.label}</p>
              <p className="text-secondary"><span className="font-medium">{DELIVERY[a.delivery]}. </span>{a.detail}</p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
