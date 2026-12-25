"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { BadgeWithDot } from "@/components/base/badges/badges";
import type { Presence, SkillStatus } from "@/domain/enums";
import { api } from "@/lib/api";
import { PRESENCE_LABEL, SKILL_STATUS_LABEL } from "@/lib/format";
import { useQuery } from "@/lib/use-query";
import { cx } from "@/utils/cx";

export const classPath = (classId: string) => `/teacher/classes/${encodeURIComponent(classId)}`;
export const learnerPath = (classId: string, studentId: string) => `${classPath(classId)}/students/${encodeURIComponent(studentId)}`;
export const summaryPath = (classId: string, studentId: string) => `${classPath(classId)}/reports/learner/${encodeURIComponent(studentId)}`;
export function assignPath(classId: string, preset: { studentIds?: string[]; skillId?: string; startHere?: boolean } = {}) {
  const query = new URLSearchParams();
  if (preset.studentIds?.length) query.set("students", preset.studentIds.join(","));
  if (preset.skillId) {
    query.set("type", "skill");
    query.set("skill", preset.skillId);
    if (preset.startHere) query.set("start", "here");
  }
  return `${classPath(classId)}/assign${query.size ? `?${query}` : ""}`;
}

/** Live class data: the event stream signals changes and polling covers a dropped stream. */
export const useClassDetail = (classId: string) =>
  useQuery(`class:${classId}`, () => api.classDetail(classId), { intervalMs: 10_000, streamUrl: api.classStreamUrl(classId) });

/** Class name for breadcrumbs, without opening a second live connection. */
export function useClassName(classId: string) {
  const { data } = useQuery("classes", api.classes);
  return data?.find((c) => c.id === classId)?.name ?? "Class";
}

export function TextLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <Link href={href} className={cx("rounded font-semibold text-brand-secondary underline-offset-2 outline-brand hover:underline focus-visible:outline-2", className)}>
      {children}
    </Link>
  );
}

const PRESENCE_COLOR = { working: "success", idle: "warning", offline: "gray", not_started: "gray" } as const satisfies Record<Presence, string>;
export function PresenceBadge({ presence }: { presence: Presence }) {
  return <BadgeWithDot size="sm" color={PRESENCE_COLOR[presence]}>{PRESENCE_LABEL[presence]}</BadgeWithDot>;
}

const SKILL_COLOR = { not_started: "gray", in_progress: "brand", validated: "success", retained: "success", review_due: "warning" } as const satisfies Record<SkillStatus, string>;
export function SkillStatusBadge({ status }: { status: SkillStatus }) {
  return <BadgeWithDot size="sm" color={SKILL_COLOR[status]}>{SKILL_STATUS_LABEL[status]}</BadgeWithDot>;
}

/** Paper needs whole tables: nothing scrolls sideways there, rows stay in one piece, and headings repeat on each page. */
export function PrintLayout() {
  return (
    <style>{`@media print {
  @page { margin: 12mm; }
  main section, main section div { overflow: visible !important; max-height: none !important; }
  main table { width: 100% !important; font-size: 9pt; }
  main th, main td { min-width: 0 !important; white-space: normal !important; padding: 4px 6px !important; height: auto !important; }
  main thead { display: table-header-group; }
  main tr, main dl > div { break-inside: avoid; }
}`}</style>
  );
}
