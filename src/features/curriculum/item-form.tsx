"use client";

import { useState } from "react";
import { Plus, Trash01 } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { ButtonUtility } from "@/components/base/buttons/button-utility";
import { NativeSelect } from "@/components/base/select/select-native";
import { FORM_NAMES, type ItemDraft } from "@/domain/authoring";
import { ITEM_POOLS, RESPONSE_TYPES, type ItemPool } from "@/domain/enums";
import { POOL_LABEL, TYPE_LABEL } from "./labels";
import { Field, Lines } from "./parts";

type Update = (item: ItemDraft) => void;
/** The message for one field of this question, e.g. "prompt" or "hints.0". */
export type ErrorAt = (path: string) => string | undefined;

const list = (values: readonly string[], label: (v: string) => string = (v) => v) => values.map((value) => ({ value, label: label(value) }));
const withoutEmpty = (map: Record<string, string>) => (Object.keys(map).length ? map : undefined);

/** Wrong numeric answers and the mistake each one shows. Rows live here so that a half-typed answer is not lost. */
function WrongAnswers({ item, onChange, mistakes, error }: { item: ItemDraft; onChange: Update; mistakes: { value: string; label: string }[]; error?: string }) {
  const [rows, setRows] = useState(() => Object.entries(item.misconceptions ?? {}).map(([answer, code]) => ({ answer, code })));
  const update = (next: typeof rows) => {
    setRows(next);
    onChange({ ...item, misconceptions: withoutEmpty(Object.fromEntries(next.filter((r) => r.answer.trim() || r.code).map((r) => [r.answer.trim(), r.code]))) });
  };
  const answers = rows.map((r) => r.answer.trim());
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="text-sm font-medium text-secondary">Common wrong answers</legend>
      <p className="text-sm text-tertiary">Teachers see the mistake when a student gives this answer.</p>
      {rows.map((row, i) => (
        <div key={i} className="flex flex-wrap items-start gap-2">
          <Field label={`Wrong answer ${i + 1}`} value={row.answer} error={answers.indexOf(answers[i]) !== i ? "This answer is already listed." : undefined} onChange={(answer) => update(rows.map((r, at) => (at === i ? { ...r, answer } : r)))} className="w-36!" />
          <NativeSelect label="Mistake it shows" value={row.code} options={[{ value: "", label: "Choose a mistake" }, ...mistakes]} onChange={(e) => update(rows.map((r, at) => (at === i ? { ...r, code: e.target.value } : r)))} className="min-w-0 flex-1 basis-48" selectClassName="w-full" />
          <ButtonUtility icon={Trash01} color="tertiary" tooltip={`Remove wrong answer ${i + 1}`} onClick={() => update(rows.filter((_, at) => at !== i))} className="mt-7" />
        </div>
      ))}
      {error && <p className="text-sm text-error-primary">{error}</p>}
      <div><Button size="sm" color="secondary" iconLeading={Plus} onClick={() => setRows([...rows, { answer: "", code: "" }])}>Add wrong answer</Button></div>
    </fieldset>
  );
}

function Choices({ item, onChange, mistakes, errorAt }: { item: ItemDraft; onChange: Update; mistakes: { value: string; label: string }[]; errorAt: ErrorAt }) {
  const choices = item.choices ?? [];
  const setMistake = (id: string, code: string) => {
    const next = { ...item.misconceptions };
    if (code) next[id] = code;
    else delete next[id];
    onChange({ ...item, misconceptions: withoutEmpty(next) });
  };
  const add = () => {
    const id = [..."abcdefgh"].find((letter) => !choices.some((c) => c.id === letter))!;
    onChange({ ...item, choices: [...choices, { id, label: "" }] });
  };
  const remove = (id: string) => {
    const rest = { ...item.misconceptions };
    delete rest[id];
    onChange({ ...item, choices: choices.filter((c) => c.id !== id), answer: item.answer === id ? "" : item.answer, misconceptions: withoutEmpty(rest) });
  };
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="text-sm font-medium text-secondary">Choices</legend>
      {choices.map((choice, i) => (
        <div key={choice.id} className="flex flex-wrap items-start gap-2 border-b border-secondary pb-3">
          <Field label={`Choice ${i + 1}`} value={choice.label} error={errorAt(`choices.${i}.label`)} onChange={(label) => onChange({ ...item, choices: choices.map((c) => (c.id === choice.id ? { ...c, label } : c)) })} className="min-w-0 flex-1 basis-48" />
          {choice.id === item.answer ? <p className="mt-8 flex-1 basis-40 text-sm font-semibold text-success-primary">Correct answer</p> : (
            <NativeSelect label={`Mistake choice ${i + 1} shows`} value={item.misconceptions?.[choice.id] ?? ""} options={[{ value: "", label: "None recorded" }, ...mistakes]} onChange={(e) => setMistake(choice.id, e.target.value)} className="min-w-0 flex-1 basis-48" selectClassName="w-full" />
          )}
          <ButtonUtility icon={Trash01} color="tertiary" tooltip={`Remove choice ${i + 1}`} onClick={() => remove(choice.id)} className="mt-7" />
        </div>
      ))}
      {errorAt("choices") && <p className="text-sm text-error-primary">{errorAt("choices")}</p>}
      {errorAt("misconceptions") && <p className="text-sm text-error-primary">{errorAt("misconceptions")}</p>}
      {choices.length < 6 && <div><Button size="sm" color="secondary" iconLeading={Plus} onClick={add}>Add choice</Button></div>}
      <NativeSelect
        label="Correct answer" value={item.answer} hint={errorAt("answer")} aria-invalid={Boolean(errorAt("answer"))} className="max-w-md" selectClassName="w-full"
        options={[{ value: "", label: "Choose the correct answer", disabled: true }, ...choices.map((c, i) => ({ value: c.id, label: c.label || `Choice ${i + 1}` }))]}
        onChange={(e) => {
          const rest = { ...item.misconceptions };
          delete rest[e.target.value];
          onChange({ ...item, answer: e.target.value, misconceptions: withoutEmpty(rest) });
        }}
      />
    </fieldset>
  );
}

/** Every field of one question. Changes go to the page at once and are stored when the author saves. */
export function ItemForm({ item, onChange, mistakes, errorAt }: { item: ItemDraft; onChange: Update; mistakes: { value: string; label: string }[]; errorAt: ErrorAt }) {
  const multiple = item.responseType === "multiple_choice";
  const setPool = (pool: ItemPool) => onChange({ ...item, pool, form: pool === "check" ? item.form ?? "A" : undefined });
  const setType = (responseType: ItemDraft["responseType"]) => {
    const wasMultiple = multiple;
    const isMultiple = responseType === "multiple_choice";
    // Choices and typed answers have different keys, so neither the key nor the wrong answers carry over.
    onChange({
      ...item, responseType, choices: isMultiple ? item.choices ?? [{ id: "a", label: "" }, { id: "b", label: "" }] : undefined,
      ...(wasMultiple === isMultiple ? {} : { answer: "", misconceptions: undefined }),
    });
  };
  return (
    <div className="flex flex-col gap-5">
      <Field label="Question" rows={3} value={item.prompt} error={errorAt("prompt")} onChange={(prompt) => onChange({ ...item, prompt })} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <NativeSelect label="Pool" value={item.pool} options={list(ITEM_POOLS, (p) => POOL_LABEL[p as ItemPool])} onChange={(e) => setPool(e.target.value as ItemPool)} selectClassName="w-full" />
        {item.pool === "check" && (
          <NativeSelect label="Check form" value={item.form ?? ""} hint={errorAt("form")} options={list(FORM_NAMES, (f) => `Form ${f}`)} onChange={(e) => onChange({ ...item, form: e.target.value as ItemDraft["form"] })} selectClassName="w-full" />
        )}
        <NativeSelect label="Difficulty band" value={String(item.band)} options={list(["1", "2", "3", "4"], (b) => `Band ${b}`)} onChange={(e) => onChange({ ...item, band: Number(e.target.value) as ItemDraft["band"] })} selectClassName="w-full" />
        <NativeSelect label="Answer type" value={item.responseType} options={list(RESPONSE_TYPES, (t) => TYPE_LABEL[t as ItemDraft["responseType"]])} onChange={(e) => setType(e.target.value as ItemDraft["responseType"])} selectClassName="w-full" />
      </div>
      {multiple ? <Choices item={item} onChange={onChange} mistakes={mistakes} errorAt={errorAt} /> : (
        <>
          <Field label="Correct answer" value={item.answer} error={errorAt("answer")} hint={item.responseType === "fraction" ? "A fraction such as 3/4. Equal fractions are also accepted." : "A whole number."} onChange={(answer) => onChange({ ...item, answer })} className="max-w-xs" />
          <WrongAnswers item={item} onChange={onChange} mistakes={mistakes} error={errorAt("misconceptions")} />
        </>
      )}
      <Field label="Explanation" rows={3} value={item.explanation} error={errorAt("explanation")} hint="Shown to the student after practice and results." onChange={(explanation) => onChange({ ...item, explanation })} />
      <Lines legend="Hints" name="Hint" hint="Given one at a time during practice. Do not state the answer." values={item.hints} max={4} errorAt={(i) => errorAt(`hints.${i}`)} onChange={(hints) => onChange({ ...item, hints })} />
      <Field label="Different example" rows={3} optional value={item.alternateExample ?? ""} error={errorAt("alternateExample")} hint="Offered when a student asks for another example. Use other numbers." onChange={(v) => onChange({ ...item, alternateExample: v || undefined })} />
      <Field label="Question family" value={item.family} error={errorAt("family")} hint="Questions that differ only in numbers share a family. A student does not meet the same family again in a later check." onChange={(family) => onChange({ ...item, family })} />
    </div>
  );
}
