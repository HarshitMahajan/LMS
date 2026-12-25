"use client";

import { Checkbox } from "@/components/base/checkbox/checkbox";
import { NativeSelect } from "@/components/base/select/select-native";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { STRAND_NAMES, type SkillDraft } from "@/domain/authoring";
import type { ErrorAt } from "./item-form";
import { Field, Lines } from "./parts";

const GRADES = Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: `Grade ${i + 1}` }));
const STRANDS = STRAND_NAMES.map((value) => ({ value, label: value[0].toUpperCase() + value.slice(1) }));

export function SkillForm({ skillId, skill, onChange, skills, errorAt }: {
  skillId: string; skill: SkillDraft; onChange: (skill: SkillDraft) => void; skills: { id: string; title: string }[]; errorAt: ErrorAt;
}) {
  const { lesson } = skill;
  const setLesson = (next: Partial<SkillDraft["lesson"]>) => onChange({ ...skill, lesson: { ...lesson, ...next } });
  const setExample = (next: Partial<SkillDraft["lesson"]["workedExample"]>) => setLesson({ workedExample: { ...lesson.workedExample, ...next } });
  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader title="Skill" />
        <CardBody className="flex flex-col gap-5">
          <Field label="Title" value={skill.title} error={errorAt("title")} onChange={(title) => onChange({ ...skill, title })} />
          <Field label="Objective" rows={2} value={skill.objective} error={errorAt("objective")} onChange={(objective) => onChange({ ...skill, objective })} />
          <div className="grid gap-4 sm:grid-cols-3">
            <NativeSelect label="Strand" value={skill.strand} options={STRANDS} onChange={(e) => onChange({ ...skill, strand: e.target.value as SkillDraft["strand"] })} selectClassName="w-full" />
            <NativeSelect label="Grade" value={String(skill.grade)} options={GRADES} onChange={(e) => onChange({ ...skill, grade: Number(e.target.value) })} selectClassName="w-full" />
            <Field label="Standard" value={skill.standard} error={errorAt("standard")} onChange={(standard) => onChange({ ...skill, standard })} />
          </div>
          <Field label="Short name" value={skill.shortName} error={errorAt("shortName")} hint="Used in the middle of a sentence, such as &quot;unit rates&quot;." onChange={(shortName) => onChange({ ...skill, shortName })} />
          <Field label="Small-group activity" rows={3} value={skill.miniLesson} error={errorAt("miniLesson")} hint="Suggested to teachers who group students on this skill." onChange={(miniLesson) => onChange({ ...skill, miniLesson })} />
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Lesson" description="Students read this before practice." />
        <CardBody className="flex flex-col gap-5">
          <Field label="Introduction" rows={4} value={lesson.intro} error={errorAt("lesson.intro")} onChange={(intro) => setLesson({ intro })} />
          <Field label="Worked example" rows={2} value={lesson.workedExample.problem} error={errorAt("lesson.workedExample.problem")} onChange={(problem) => setExample({ problem })} />
          <Lines legend="Steps of the example" name="Step" values={lesson.workedExample.steps} max={8} errorAt={(i) => errorAt(`lesson.workedExample.steps.${i}`) ?? (i === 0 ? errorAt("lesson.workedExample.steps") : undefined)} onChange={(steps) => setExample({ steps })} />
          <Field label="Answer to the example" value={lesson.workedExample.answer} error={errorAt("lesson.workedExample.answer")} onChange={(answer) => setExample({ answer })} />
          <Field label="Key idea" rows={2} value={lesson.keyIdea} error={errorAt("lesson.keyIdea")} onChange={(keyIdea) => setLesson({ keyIdea })} />
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Prerequisites" description="Skills a student should have validated before this one." />
        <CardBody>
          <fieldset>
            <legend className="sr-only">Prerequisites</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {skills.filter((s) => s.id !== skillId).map((s) => (
                <Checkbox
                  key={s.id} label={s.title} isSelected={skill.prerequisites.includes(s.id)}
                  onChange={(on) => onChange({ ...skill, prerequisites: on ? [...skill.prerequisites, s.id] : skill.prerequisites.filter((id) => id !== s.id) })}
                />
              ))}
            </div>
            {errorAt("prerequisites") && <p className="mt-3 text-sm text-error-primary">{errorAt("prerequisites")}</p>}
          </fieldset>
        </CardBody>
      </Card>
    </div>
  );
}
