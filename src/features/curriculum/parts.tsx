"use client";

import type { ReactNode } from "react";
import { CheckCircle, Plus, Trash01, XCircle } from "@untitledui/icons";
import { Badge } from "@/components/base/badges/badges";
import { ButtonUtility } from "@/components/base/buttons/button-utility";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { TextArea } from "@/components/base/textarea/textarea";
import type { FieldChange, ReviewStatus, SkillChange } from "@/domain/authoring";
import type { ValidationResult } from "@/domain/rules/publish";
import { poolLabel } from "./labels";

export const linkClass = "rounded font-semibold text-brand-secondary underline-offset-4 outline-brand hover:underline focus-visible:outline-2";
export const draftSkillHref = (id: string) => `/curriculum/draft/skills/${encodeURIComponent(id)}`;

const STATUS: Record<ReviewStatus | "unchanged", { label: string; color: "gray" | "blue" | "warning" | "success" | "error" }> = {
  unchanged: { label: "Unchanged", color: "gray" }, editing: { label: "Editing", color: "blue" }, submitted: { label: "Waiting for review", color: "warning" },
  approved: { label: "Approved", color: "success" }, returned: { label: "Sent back", color: "error" },
};
export const StatusBadge = ({ status }: { status: ReviewStatus | "unchanged" }) => <Badge size="sm" color={STATUS[status].color}>{STATUS[status].label}</Badge>;

export function Notice({ tone = "warning", title, children, action }: { tone?: "warning" | "error" | "gray"; title: string; children?: ReactNode; action?: ReactNode }) {
  const look = { warning: "bg-warning-primary text-warning-primary", error: "bg-error-primary text-error-primary", gray: "bg-secondary text-primary" }[tone];
  return (
    <div role={tone === "error" ? "alert" : "note"} className={`flex flex-wrap items-center justify-between gap-3 rounded-lg px-4 py-3 text-sm ${look}`}>
      <div className="min-w-0 flex-1 basis-64">
        <p className="font-semibold">{title}</p>
        {children && <div className="mt-0.5 text-secondary">{children}</div>}
      </div>
      {action}
    </div>
  );
}

export function CheckList({ checks }: { checks: ValidationResult[] }) {
  return (
    <ul className="divide-y divide-secondary">
      {checks.map((v) => (
        <li key={v.check} className="flex gap-3 px-4 py-3 md:px-6">
          {v.passed ? <CheckCircle aria-hidden="true" className="size-5 shrink-0 text-fg-success-primary" /> : <XCircle aria-hidden="true" className="size-5 shrink-0 text-fg-error-primary" />}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-primary">{v.check}</p>
            <p className="text-sm break-words text-tertiary">{v.detail}</p>
          </div>
          <Badge size="sm" color={v.passed ? "success" : "error"}>{v.passed ? "Passed" : "Failed"}</Badge>
        </li>
      ))}
    </ul>
  );
}

/* ---------- differences ---------- */

function Fields({ fields }: { fields: FieldChange[] }) {
  return (
    <dl className="flex flex-col gap-3">
      {fields.map((f) => (
        <div key={f.field}>
          <dt className="text-sm font-semibold text-secondary">{f.field}</dt>
          <dd className="mt-1 grid gap-2 text-sm whitespace-pre-line text-primary sm:grid-cols-2">
            <p className="rounded-lg bg-secondary px-3 py-2 break-words"><span className="block text-xs font-semibold text-tertiary">Before</span>{f.before ?? "Empty"}</p>
            <p className="rounded-lg px-3 py-2 break-words ring-1 ring-secondary ring-inset"><span className="block text-xs font-semibold text-tertiary">After</span>{f.after ?? "Empty"}</p>
          </dd>
        </div>
      ))}
    </dl>
  );
}
const KIND = { added: { label: "Added", color: "success" }, removed: { label: "Removed", color: "error" }, edited: { label: "Edited", color: "blue" } } as const;

/** What changed in one skill, in words. */
export function ChangeView({ change }: { change: SkillChange }) {
  return (
    <div className="flex flex-col gap-5">
      {change.kind !== "edited" && <p className="text-sm text-secondary">This whole skill was {change.kind}.</p>}
      {change.fields.length > 0 && <Fields fields={change.fields} />}
      {change.reordered && <p className="text-sm text-secondary">Questions are in a different order.</p>}
      {change.items.length > 0 && (
        <ul className="flex flex-col gap-3" aria-label="Changed questions">
          {change.items.map((item) => (
            <li key={`${item.kind}-${item.id}`} className="rounded-lg ring-1 ring-secondary ring-inset">
              <details className="group">
                <summary className="flex cursor-pointer flex-wrap items-center gap-2 rounded-lg px-4 py-3 text-sm outline-brand focus-visible:outline-2">
                  <Badge size="sm" color={KIND[item.kind].color}>{KIND[item.kind].label}</Badge>
                  <span className="text-tertiary">{poolLabel(item.pool)}{item.form ? `, form ${item.form}` : ""}</span>
                  <span className="min-w-0 basis-full break-words text-primary sm:flex-1 sm:basis-0">{item.prompt}</span>
                </summary>
                <div className="border-t border-secondary px-4 py-4"><Fields fields={item.fields} /></div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------- form fields ---------- */

/** A labelled input, or a text area when `rows` is given. An error takes the place of the hint. */
export function Field({ label, value, onChange, error, hint, rows, optional, className }: {
  label: string; value: string; onChange: (value: string) => void; error?: string; hint?: string; rows?: number; optional?: boolean; className?: string;
}) {
  const shared = { label, value, onChange, isInvalid: Boolean(error), hint: error ?? hint, isRequired: !optional, validationBehavior: "aria" as const, className };
  return rows ? <TextArea {...shared} rows={rows} /> : <Input {...shared} autoComplete="off" />;
}

/** An ordered list of short texts, e.g. hints or steps. */
export function Lines({ legend, name, values, onChange, errorAt, max, hint }: {
  legend: string; name: string; values: string[]; onChange: (values: string[]) => void; errorAt: (index: number) => string | undefined; max: number; hint?: string;
}) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="text-sm font-medium text-secondary">{legend}</legend>
      {hint && <p className="text-sm text-tertiary">{hint}</p>}
      {values.map((value, i) => (
        <div key={i} className="flex items-start gap-2">
          <Field label={`${name} ${i + 1}`} rows={2} value={value} error={errorAt(i)} onChange={(v) => onChange(values.map((old, at) => (at === i ? v : old)))} className="min-w-0 flex-1" />
          <ButtonUtility icon={Trash01} color="tertiary" tooltip={`Remove ${name.toLowerCase()} ${i + 1}`} onClick={() => onChange(values.filter((_, at) => at !== i))} className="mt-7" />
        </div>
      ))}
      {values.length < max && <div><Button size="sm" color="secondary" iconLeading={Plus} onClick={() => onChange([...values, ""])}>{`Add ${name.toLowerCase()}`}</Button></div>}
    </fieldset>
  );
}
