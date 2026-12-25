"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, Copy01, Plus, Trash01 } from "@untitledui/icons";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { ButtonUtility } from "@/components/base/buttons/button-utility";
import { NativeSelect } from "@/components/base/select/select-native";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Empty } from "@/components/ui/states";
import type { ItemDraft, SkillContent } from "@/domain/authoring";
import { ITEM_POOLS, type ItemPool } from "@/domain/enums";
import { cx } from "@/utils/cx";
import { ItemForm, type ErrorAt } from "./item-form";
import { POOL_LABEL } from "./labels";
import { Field } from "./parts";

/** Ids of new questions are placeholders; the server gives the lasting one when the skill is saved. */
const placeholder = () => `new-${crypto.randomUUID()}`;
const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50);

function NewMistakes({ labels, known, onChange, errorAt }: { labels: Record<string, string>; known: Record<string, string>; onChange: (labels: Record<string, string>) => void; errorAt: ErrorAt }) {
  const [text, setText] = useState("");
  const code = slug(text);
  const taken = Boolean(known[code] ?? labels[code]);
  return (
    <Card>
      <CardHeader title="New mistakes" description="Describe a mistake that is not in the list yet, then choose it on a question. Descriptions no question uses are dropped when you save." />
      <CardBody className="flex flex-col gap-4">
        {Object.entries(labels).map(([key, label]) => (
          <div key={key} className="flex items-start gap-2">
            <Field label={`Mistake "${key}"`} value={label} error={errorAt(`labels.${key}`)} onChange={(v) => onChange({ ...labels, [key]: v })} className="min-w-0 flex-1" />
            <ButtonUtility icon={Trash01} color="tertiary" tooltip={`Remove mistake ${key}`} onClick={() => onChange(Object.fromEntries(Object.entries(labels).filter(([k]) => k !== key)))} className="mt-7" />
          </div>
        ))}
        <div className="flex flex-wrap items-start gap-3">
          <Field label="What the student did" optional value={text} onChange={setText} error={taken ? "This mistake is already in the list." : undefined} hint="For example: added both numbers instead of multiplying" className="min-w-0 flex-1 basis-64" />
          <Button color="secondary" className="sm:mt-6.5" isDisabled={code.length < 2 || text.trim().length < 3 || taken} onClick={() => { onChange({ ...labels, [code]: text.trim() }); setText(""); }}>Add mistake</Button>
        </div>
      </CardBody>
    </Card>
  );
}

export function ItemList({ content, onChange, mistakes, errorAt, broken, open, setOpen }: {
  content: SkillContent; onChange: (content: SkillContent) => void; mistakes: Record<string, string>; errorAt: ErrorAt;
  /** Indexes of questions that cannot be saved as they are. */
  broken: ReadonlySet<number>;
  /** Index of the question whose form is open. */
  open: number | null; setOpen: (index: number | null) => void;
}) {
  const [pool, setPool] = useState<ItemPool | "">("");
  const [said, setSaid] = useState("");
  const { items } = content;
  const options = Object.entries({ ...mistakes, ...content.labels }).map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  const shown = pool || (open !== null && items[open]?.pool) || "practice";
  const inPool = items.map((item, index) => ({ item, index })).filter(({ item }) => item.pool === shown);
  const setItems = (next: ItemDraft[]) => onChange({ ...content, items: next });

  const insert = (item: ItemDraft, at: number) => {
    setItems([...items.slice(0, at), item, ...items.slice(at)]);
    setPool(item.pool);
    setOpen(at);
  };
  const add = () => insert({
    id: placeholder(), pool: shown, ...(shown === "check" ? { form: "A" as const } : {}), band: 2, family: "", prompt: "", responseType: "whole_number", answer: "", explanation: "", hints: [],
  }, (inPool.at(-1)?.index ?? items.length - 1) + 1);
  /** Trades places with the next question of the same pool, and keeps the keyboard on the button that was pressed. */
  const move = (at: number, step: -1 | 1, button: string) => {
    const place = inPool.findIndex(({ index }) => index === at);
    const other = inPool[place + step].index;
    const next = [...items];
    [next[at], next[other]] = [next[other], next[at]];
    setItems(next);
    if (open === at) setOpen(other);
    else if (open === other) setOpen(at);
    setSaid(`Moved to place ${place + step + 1} of ${inPool.length}.`);
    requestAnimationFrame(() => document.getElementById(button)?.focus());
  };
  const remove = (at: number) => {
    setItems(items.filter((_, i) => i !== at));
    setOpen(null);
    setSaid("Question removed. Discard your changes to bring it back.");
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <NativeSelect
          label="Item pool" value={shown} className="w-full max-w-xs" selectClassName="w-full"
          options={ITEM_POOLS.map((p) => ({ value: p, label: `${POOL_LABEL[p]} (${items.filter((i) => i.pool === p).length})` }))}
          onChange={(e) => { setPool(e.target.value as ItemPool); setOpen(null); }}
        />
        <Button iconLeading={Plus} color="secondary" onClick={add}>Add question</Button>
      </div>
      <p role="status" className="sr-only">{said}</p>
      <Card>
        <CardHeader title={`${POOL_LABEL[shown]} questions`} description="A changed question is stored as a new version, so earlier work keeps the wording students saw." />
        {inPool.length === 0 ? <Empty title="No questions in this pool" description="Add the first one." /> : (
          <ol className="divide-y divide-secondary">
            {inPool.map(({ item, index }, place) => {
              const expanded = open === index;
              const label = item.prompt || "New question";
              const name = `question ${place + 1}`;
              return (
                <li key={item.id} className="px-4 py-3 md:px-6">
                  <div className="flex flex-wrap items-start gap-2">
                    <button
                      type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : index)}
                      className="flex min-w-0 flex-1 basis-56 cursor-pointer items-start gap-2 rounded-md py-1 text-left text-sm outline-brand focus-visible:outline-2"
                    >
                      <ChevronDown aria-hidden="true" className={cx("mt-0.5 size-4 shrink-0 text-fg-quaternary", !expanded && "-rotate-90")} />
                      <span className="min-w-0 break-words text-primary"><span className="font-semibold">{place + 1}.</span> {label}</span>
                    </button>
                    <span className="flex items-center gap-1">
                      {broken.has(index) && <Badge size="sm" color="error">Needs a fix</Badge>}
                      {item.form && <Badge size="sm" color="gray">{`Form ${item.form}`}</Badge>}
                      <ButtonUtility id={`up-${item.id}`} size="sm" icon={ArrowUp} color="tertiary" tooltip={`Move ${name} up`} isDisabled={place === 0} onClick={() => move(index, -1, `up-${item.id}`)} />
                      <ButtonUtility id={`down-${item.id}`} size="sm" icon={ArrowDown} color="tertiary" tooltip={`Move ${name} down`} isDisabled={place === inPool.length - 1} onClick={() => move(index, 1, `down-${item.id}`)} />
                      <ButtonUtility size="sm" icon={Copy01} color="tertiary" tooltip={`Duplicate ${name}`} onClick={() => insert({ ...structuredClone(item), id: placeholder() }, index + 1)} />
                      <ButtonUtility size="sm" icon={Trash01} color="tertiary" tooltip={`Remove ${name}`} onClick={() => remove(index)} />
                    </span>
                  </div>
                  {expanded && (
                    <div className="mt-4 mb-3">
                      <ItemForm key={item.id} item={item} mistakes={options} errorAt={(path) => errorAt(`items.${index}.${path}`)} onChange={(next) => setItems(items.map((old, i) => (i === index ? next : old)))} />
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </Card>
      <NewMistakes labels={content.labels} known={mistakes} errorAt={errorAt} onChange={(labels) => onChange({ ...content, labels })} />
    </div>
  );
}
