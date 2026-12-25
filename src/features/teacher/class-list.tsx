"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/shell/page-header";
import { Card, CardBody } from "@/components/ui/card";
import { Empty, ErrorState, Loading, StaleBanner } from "@/components/ui/states";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/use-query";
import { classPath, TextLink } from "./shared";

export function ClassList() {
  const router = useRouter();
  const { data, error, stale, refetch } = useQuery("classes", api.classes, { intervalMs: 30_000 });
  const only = data?.length === 1 ? data[0].id : null;
  useEffect(() => {
    if (only) router.replace(classPath(only));
  }, [only, router]);

  return (
    <>
      <PageHeader title="Your classes" description="Choose a class to see who needs help." />
      <StaleBanner show={stale && !!data} />
      {!data ? (
        error ? <ErrorState error={error} onRetry={refetch} /> : <Loading label="Loading classes" />
      ) : only ? (
        <Loading label="Opening your class" />
      ) : data.length === 0 ? (
        <Card><Empty title="No classes yet" description="Your school administrator adds classes and rosters. They will appear here." /></Card>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {data.map((c) => (
            <li key={c.id}>
              <Card>
                <CardBody>
                  <h2 className="text-md font-semibold"><TextLink href={classPath(c.id)}>{c.name}</TextLink></h2>
                  <p className="mt-1 text-sm text-tertiary">Grade {c.grade} · {c.period}</p>
                  <p className="mt-3 text-sm text-secondary">
                    {c.studentCount} {c.studentCount === 1 ? "student" : "students"} · {c.openFlags} open {c.openFlags === 1 ? "flag" : "flags"}
                  </p>
                </CardBody>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
