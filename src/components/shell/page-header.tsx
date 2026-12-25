import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "@untitledui/icons";

export function PageHeader({ title, description, actions, breadcrumbs }: {
  title: ReactNode; description?: ReactNode; actions?: ReactNode; breadcrumbs?: { label: string; href?: string }[];
}) {
  return (
    <header className="flex flex-col gap-4 border-b border-secondary pb-5 print:border-0">
      {breadcrumbs && (
        <nav aria-label="Breadcrumb" className="print:hidden">
          <ol className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            {breadcrumbs.map((c, i) => (
              <li key={c.label} className="flex items-center gap-2">
                {i > 0 && <ChevronRight className="size-4 text-fg-quaternary" aria-hidden="true" />}
                {c.href ? <Link href={c.href} className="rounded text-tertiary outline-brand hover:text-secondary focus-visible:outline-2">{c.label}</Link>
                  : <span aria-current="page" className="text-brand-secondary">{c.label}</span>}
              </li>
            ))}
          </ol>
        </nav>
      )}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-display-xs font-semibold text-primary">{title}</h1>
          {description && <p className="mt-1 text-md text-tertiary">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-3 print:hidden">{actions}</div>}
      </div>
    </header>
  );
}
