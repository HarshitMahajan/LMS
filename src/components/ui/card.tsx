import type { ReactNode } from "react";
import { cx } from "@/utils/cx";

/** Flat surface: a 1px ring, never a shadow. */
export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cx("rounded-xl bg-primary ring-1 ring-secondary ring-inset", className)}>{children}</section>;
}
export function CardHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-secondary px-4 py-4 md:px-6">
      <div className="min-w-0">
        <h2 className="text-md font-semibold text-primary">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-tertiary">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 gap-3">{actions}</div>}
    </div>
  );
}
export function CardBody({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("px-4 py-5 md:px-6", className)}>{children}</div>;
}
export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <Card className="px-4 py-5 md:px-5">
      <p className="text-sm font-medium text-tertiary">{label}</p>
      <p className="mt-2 text-display-sm font-semibold text-primary tabular-nums">{value}</p>
      {hint && <p className="mt-1 text-sm text-tertiary">{hint}</p>}
    </Card>
  );
}
