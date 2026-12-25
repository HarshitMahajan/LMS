"use client";

import { useState } from "react";
import { NativeSelect } from "@/components/base/select/select-native";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Empty, ErrorState, Loading } from "@/components/ui/states";
import type { SkillContent, StudentPreview } from "@/domain/authoring";
import type { ItemPool } from "@/domain/enums";
import { MathText } from "@/features/student/math-text";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/use-query";
import { POOL_LABEL, TYPE_LABEL } from "./labels";
import { Notice } from "./parts";

type Shown = StudentPreview["items"][number];

function Lesson({ title, objective, lesson }: Pick<StudentPreview, "title" | "objective" | "lesson">) {
  return (
    <Card>
      <CardHeader title={title} description={<MathText text={objective} />} />
      <CardBody className="flex flex-col gap-4 text-md text-secondary">
        <p><MathText text={lesson.intro} /></p>
        <div>
          <h3 className="text-sm font-semibold text-primary">Worked example</h3>
          <p className="mt-1"><MathText text={lesson.workedExample.problem} /></p>
          <ol className="mt-2 list-decimal space-y-1 pl-5">{lesson.workedExample.steps.map((s, i) => <li key={i}><MathText text={s} /></li>)}</ol>
          <p className="mt-2 font-semibold text-primary">Answer: <MathText text={lesson.workedExample.answer} /></p>
        </div>
        <p className="rounded-lg bg-secondary px-4 py-3"><span className="font-semibold">Key idea:</span> <MathText text={lesson.keyIdea} /></p>
      </CardBody>
    </Card>
  );
}

function Question({ item, place }: { item: Shown; place: number }) {
  return (
    <>
      <p className="text-md break-words text-primary"><span className="font-semibold">{place}.</span> <MathText text={item.prompt} /></p>
      {item.choices ? (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">{item.choices.map((c) => <li key={c.id} className="rounded-lg px-3 py-2 text-sm text-primary ring-1 ring-secondary ring-inset"><MathText text={c.label} /></li>)}</ul>
      ) : <p className="mt-2 text-sm text-tertiary">Typed answer: {TYPE_LABEL[item.responseType].toLowerCase()}</p>}
    </>
  );
}

/** The student side comes from the server without any key, so what is missing there is really missing. */
export function Preview({ skillId, revision, content, mistakes, dirty }: { skillId: string; revision: number; content: SkillContent; mistakes: Record<string, string>; dirty: boolean }) {
  const [as, setAs] = useState<"student" | "author">("student");
  const [pool, setPool] = useState<ItemPool>("practice");
  const { data, error, loading, refetch } = useQuery(`draft-preview-${skillId}-${revision}`, () => api.previewDraftSkill(skillId));
  const pools = [...new Set(content.items.map((i) => i.pool))];
  const labels = { ...mistakes, ...content.labels };
  const authored = content.items.filter((i) => i.pool === pool);
  const seen = data?.items.filter((i) => i.pool === pool) ?? [];
  const count = as === "student" ? seen.length : authored.length;
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap gap-4">
        <NativeSelect label="View as" value={as} options={[{ value: "student", label: "Student" }, { value: "author", label: "Author, with answers" }]} onChange={(e) => setAs(e.target.value as typeof as)} className="w-full sm:w-60" selectClassName="w-full" />
        <NativeSelect label="Questions" value={pool} options={pools.map((p) => ({ value: p, label: POOL_LABEL[p] }))} onChange={(e) => setPool(e.target.value as ItemPool)} className="w-full sm:w-60" selectClassName="w-full" />
      </div>
      {as === "student" && dirty && <Notice title="This is the last saved version">Save your changes to see them as a student.</Notice>}
      {as === "student" && loading && <Loading label="Loading the preview" />}
      {as === "student" && !data && error && <ErrorState error={error} onRetry={refetch} />}
      {(as === "author" || data) && (
        <>
          <Lesson {...(as === "student" ? data! : { title: content.skill.title, objective: content.skill.objective, lesson: content.skill.lesson })} />
          <Card>
            <CardHeader title={`${POOL_LABEL[pool]} questions`} description={as === "student" ? "Exactly what a student's browser receives." : "Answers, hints and mistakes are shown."} />
            {count === 0 ? <Empty title="No questions in this pool" /> : (
              <ol className="divide-y divide-secondary">
                {as === "student" ? seen.map((item, i) => <li key={item.id} className="px-4 py-4 md:px-6"><Question item={item} place={i + 1} /></li>) : authored.map((item, i) => {
                  const name = (id: string) => item.choices?.find((c) => c.id === id)?.label ?? id;
                  return (
                    <li key={item.id} className="px-4 py-4 md:px-6">
                      <Question item={{ ...item, form: item.form ?? null }} place={i + 1} />
                      <dl className="mt-3 flex flex-col gap-2 rounded-lg bg-secondary px-4 py-3 text-sm text-secondary">
                        <div><dt className="inline font-semibold">Correct answer: </dt><dd className="inline"><MathText text={name(item.answer)} /></dd></div>
                        <div><dt className="inline font-semibold">Explanation: </dt><dd className="inline"><MathText text={item.explanation} /></dd></div>
                        {item.hints.map((h, n) => <div key={n}><dt className="inline font-semibold">Hint {n + 1}: </dt><dd className="inline"><MathText text={h} /></dd></div>)}
                        {item.alternateExample && <div><dt className="inline font-semibold">Different example: </dt><dd className="inline"><MathText text={item.alternateExample} /></dd></div>}
                        {Object.entries(item.misconceptions ?? {}).map(([wrong, code]) => <div key={wrong}><dt className="inline font-semibold">Answer {name(wrong)}: </dt><dd className="inline">{labels[code] ?? code}</dd></div>)}
                      </dl>
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
