"use client";

import { Button } from "@/components/base/buttons/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Empty, ErrorState, Loading } from "@/components/ui/states";
import { POLICY } from "@/domain/enums";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/use-query";
import { PracticePlayer } from "./practice-player";
import { PublicPage } from "./site-frame";

const STEPS = [
  { title: "1. Teacher assigns a goal", body: "Sign in as a teacher, open a class and assign a placement check or a target skill.", cta: "Sign in as a teacher" },
  { title: "2. Student takes the next step", body: "Sign in as a student. Today shows one action: placement, lesson and practice, or a check. If a prerequisite comes first, it says why.", cta: "Sign in as a student" },
  { title: "3. Independent check", body: `The student answers ${POLICY.checkLength} unseen questions with no hints. ${POLICY.checkPass} or more records the skill as validated; otherwise a corrective lesson and a fresh form follow.`, cta: "Sign in to take a check" },
  { title: "4. Teacher acts on evidence", body: "Back as the teacher, review the attention queue, the learner's timeline, suggested groups and the class report.", cta: "Sign in to review as a teacher" },
  { title: "5. School oversight", body: "School admin, curriculum and safety accounts show rosters, the school report, answer keys and restricted case handling.", cta: "Choose another role" },
];

function Sample() {
  const { data, error, loading, refetch } = useQuery("practice-index", api.practiceIndex);
  if (loading) return <Loading label="Loading a sample" />;
  if (!data) return error ? <ErrorState error={error} onRetry={refetch} /> : null;
  if (!data[0]) return <Card><Empty title="No sample available" description="Public practice has not been published." /></Card>;
  return <PracticePlayer slug={data[0].slug} />;
}

export function Demo() {
  return (
    <PublicPage title="Walk through the loop" intro="The demo uses synthetic people and classes. Follow the steps in order to see how one student's work reaches the teacher.">
      <ol className="flex flex-col gap-3">
        {STEPS.map((s) => (
          <li key={s.title}>
            <Card>
              <CardHeader title={s.title} />
              <CardBody className="flex flex-col items-start gap-4">
                <p className="text-md text-tertiary">{s.body}</p>
                <Button color="secondary" href="/sign-in">{s.cta}</Button>
              </CardBody>
            </Card>
          </li>
        ))}
      </ol>
      <section aria-labelledby="sample-heading" className="flex flex-col gap-4 border-t border-secondary pt-8">
        <div>
          <h2 id="sample-heading" className="text-display-xs font-semibold text-primary">Try a sample without signing in</h2>
          <p className="mt-1 text-md text-tertiary">Anonymous practice with immediate feedback.</p>
        </div>
        <Sample />
        <div className="flex flex-wrap gap-3">
          <Button color="secondary" href="/practice">All practice sets</Button>
          <Button href="/contact">Ask about a pilot</Button>
        </div>
      </section>
    </PublicPage>
  );
}
