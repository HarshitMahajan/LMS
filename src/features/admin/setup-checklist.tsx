"use client";

import { CheckCircle, Circle } from "@untitledui/icons";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Card, CardHeader } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/states";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/use-query";

/** Shown on the admin home until every item is done. The server works each one out from current records. */
export function SetupChecklist() {
  const { data, error, refetch } = useQuery("admin-setup", api.setup);
  if (error && !data) return <Card><ErrorState error={error} onRetry={refetch} /></Card>;
  if (!data || data.complete) return null;
  const done = data.items.filter((i) => i.done).length;
  return (
    <Card>
      <CardHeader title="Set up your school" description="Finish these before students start." actions={<Badge size="md" color="gray">{done} of {data.items.length} done</Badge>} />
      <ol className="divide-y divide-secondary">
        {data.items.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 md:px-6">
            <div className="flex min-w-0 flex-1 basis-56 items-start gap-3">
              {item.done ? <CheckCircle aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-fg-success-primary" /> : <Circle aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-fg-quaternary" />}
              <div className="min-w-0">
                <p className="text-sm font-semibold text-primary">{item.label}<span className="sr-only">{item.done ? " (done)" : " (to do)"}</span></p>
                <p className="text-sm text-tertiary">{item.detail}</p>
              </div>
            </div>
            <Button color={item.done ? "link-gray" : "secondary"} href={item.href} aria-label={`${item.done ? "Review" : "Open"}: ${item.label}`}>{item.done ? "Review" : "Open"}</Button>
          </li>
        ))}
      </ol>
    </Card>
  );
}
