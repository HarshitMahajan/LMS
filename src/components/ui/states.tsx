"use client";

import type { ReactNode } from "react";
import { AlertCircle, Inbox01, Lock01 } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { FeaturedIcon } from "@/components/foundations/featured-icon/featured-icon";
import type { ApiError } from "@/lib/api";

export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" className="flex flex-col gap-4">
      <span className="sr-only">{label}</span>
      {[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-xl bg-secondary motion-reduce:animate-none" />)}
    </div>
  );
}
export function Empty({ title, description, action, icon = Inbox01 }: { title: string; description?: string; action?: ReactNode; icon?: typeof Inbox01 }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <FeaturedIcon icon={icon} color="gray" theme="modern" size="md" />
      <h3 className="mt-4 text-md font-semibold text-primary">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-tertiary">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
export function ErrorState({ error, onRetry }: { error: ApiError; onRetry?: () => void }) {
  const denied = error.status === 401 || error.status === 403;
  return (
    <div role="alert">
      <Empty
        icon={denied ? Lock01 : AlertCircle}
        title={denied ? "You don't have access to this" : error.status === 404 ? "Not found" : "Something went wrong"}
        description={error.message}
        action={
          denied ? <Button href="/sign-in">Sign in</Button>
            : onRetry ? <Button color="secondary" onClick={onRetry}>Try again</Button> : undefined
        }
      />
    </div>
  );
}
export function StaleBanner({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <p role="status" className="rounded-lg bg-warning-primary px-4 py-3 text-sm font-medium text-warning-primary">
      Connection lost. Showing the last saved view and retrying.
    </p>
  );
}
