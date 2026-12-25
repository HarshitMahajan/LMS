"use client";

import { Button } from "@/components/base/buttons/button";
import { Card } from "@/components/ui/card";
import { Empty, ErrorState, Loading } from "@/components/ui/states";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/use-query";
import { PracticePlayer } from "./practice-player";
import { PublicPage } from "./site-frame";

export function PracticeIndexScreen() {
  const { data, error, loading, refetch } = useQuery("practice-index", api.practiceIndex);
  return (
    <PublicPage title="Free practice" intro="Short sets with feedback after each question. No account, no sign-up, and nothing saved to a student record.">
      {loading && <Loading label="Loading practice sets" />}
      {error && !data && <ErrorState error={error} onRetry={refetch} />}
      {data?.length === 0 && <Card><Empty title="No practice sets yet" description="Public practice has not been published." /></Card>}
      {data && data.length > 0 && (
        <ul className="flex flex-col gap-3">
          {data.map((s) => (
            <li key={s.slug}>
              <Card className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                <div className="min-w-0">
                  <h2 className="text-md font-semibold text-primary">{s.title}</h2>
                  <p className="text-sm text-tertiary">Grade {s.grade} · {s.standard} · {s.questionCount} questions</p>
                </div>
                <Button color="secondary" href={`/practice/${encodeURIComponent(s.slug)}`} aria-label={`Start practice: ${s.title}`}>Start practice</Button>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </PublicPage>
  );
}

export function PracticeSetScreen({ slug }: { slug: string }) {
  return (
    <PublicPage title="Practice" intro="Feedback appears after each answer. Nothing is saved to a student record.">
      <PracticePlayer slug={slug} />
      <div><Button color="link-color" href="/practice">All practice sets</Button></div>
    </PublicPage>
  );
}
