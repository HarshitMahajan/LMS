"use client";

import { useState, type FormEvent } from "react";
import { Plus } from "@untitledui/icons";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { Input } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/select-native";
import { PageHeader } from "@/components/shell/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Modal } from "@/components/ui/overlay";
import { Empty, ErrorState, Loading, StaleBanner } from "@/components/ui/states";
import type { AdminClass, AdminPerson } from "@/domain/contracts";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useQuery } from "@/lib/use-query";
import { Failure, Success, useAction } from "./parts";
import { SignInCards } from "./sign-in-cards";

const GRADES = [3, 4, 5, 6, 7, 8].map((g) => ({ value: String(g), label: `Grade ${g}` }));

/** Mounted per class, so it always starts from the saved values. */
function ClassForm({ room, teachers, onClose, onSaved }: { room: AdminClass | null; teachers: AdminPerson[]; onClose: () => void; onSaved: (c: AdminClass) => void }) {
  const [name, setName] = useState(room?.name ?? "");
  const [grade, setGrade] = useState(String(room?.grade ?? 6));
  const [period, setPeriod] = useState(room?.period ?? "");
  const [chosen, setChosen] = useState<string[]>(room?.teachers.filter((t) => t.active).map((t) => t.id) ?? []);
  const [invalid, setInvalid] = useState(false);
  const { busy, failure, run } = useAction();

  function submit(event: FormEvent) {
    event.preventDefault();
    if (name.trim().length < 2) return setInvalid(true);
    const body = { name: name.trim(), grade: Number(grade), period: period.trim(), teacherIds: chosen };
    void run(async () => onSaved(room ? await api.updateClass(room.id, body) : await api.createClass(body)));
  }

  return (
    <Modal
      isOpen
      onOpenChange={(open) => !open && !busy && onClose()}
      title={room ? `Edit ${room.name}` : "Create a class"}
      footer={
        <>
          <Button color="secondary" onClick={onClose} isDisabled={busy}>Cancel</Button>
          <Button type="submit" form="class-form" isLoading={busy} showTextWhileLoading>{room ? "Save changes" : "Create class"}</Button>
        </>
      }
    >
      <form id="class-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Input label="Class name" value={name} onChange={(v) => { setName(v); setInvalid(false); }} isRequired isInvalid={invalid} hint={invalid ? "Enter a class name." : undefined} validationBehavior="aria" maxLength={80} />
        <div className="grid gap-4 sm:grid-cols-2">
          <NativeSelect label="Grade" value={grade} onChange={(e) => setGrade(e.target.value)} options={GRADES} selectClassName="w-full" />
          <Input label="Period (optional)" value={period} onChange={setPeriod} maxLength={40} />
        </div>
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1.5 text-sm font-medium text-secondary">Teachers</legend>
          {teachers.map((t) => (
            <Checkbox key={t.id} label={t.name} hint={t.email} isSelected={chosen.includes(t.id)} onChange={(on) => setChosen((ids) => (on ? [...ids, t.id] : ids.filter((id) => id !== t.id)))} />
          ))}
          {teachers.length === 0 && <p className="text-sm text-tertiary">No active teachers yet. You can create the class now and add teachers from People later.</p>}
          {room && <p className="text-sm text-tertiary">A teacher you remove loses access to this class immediately.</p>}
        </fieldset>
        <Failure>{failure}</Failure>
      </form>
    </Modal>
  );
}

const CONFIRM = {
  code: { title: "Change the join code?", action: "Change code", body: "The current code stops working for sign-in right away. Reprint cards or tell students the new code." },
  archive: { title: "Archive this class?", action: "Archive class", body: "Students and teachers lose access to the class immediately and its join code stops working. Work already done is kept. Students stay in your school and can be moved to another class from People. An archived class cannot be reopened." },
} as const;

export function Classes() {
  const { data, error, loading, stale, refetch } = useQuery("admin-classes", api.adminClasses);
  const people = useQuery("admin-people", api.adminPeople);
  const [form, setForm] = useState<{ room: AdminClass | null } | null>(null);
  const [confirm, setConfirm] = useState<{ kind: keyof typeof CONFIRM; room: AdminClass } | null>(null);
  const [status, setStatus] = useState("");
  const { busy, failure, run, clear } = useAction();
  const open = data?.filter((c) => !c.archivedAt) ?? [];
  const archived = data?.filter((c) => c.archivedAt) ?? [];
  const ask = (kind: keyof typeof CONFIRM, room: AdminClass) => { clear(); setStatus(""); setConfirm({ kind, room }); };

  async function apply() {
    if (!confirm) return;
    const { kind, room } = confirm;
    const ok = await run(async () => {
      const saved = await (kind === "code" ? api.regenerateJoinCode : api.archiveClass)(room.id);
      setStatus(kind === "code" ? `The new join code for ${room.name} is ${saved.joinCode}.` : `${room.name} was archived.`);
    });
    if (!ok) return;
    setConfirm(null);
    await refetch();
  }

  return (
    <>
      <PageHeader title="Classes" description="Who teaches each class, how students join, and their sign-in cards." actions={<Button iconLeading={Plus} isDisabled={!people.data} onClick={() => { setStatus(""); setForm({ room: null }); }}>Create class</Button>} />
      {loading && <Loading label="Loading classes" />}
      {error && !data && <ErrorState error={error} onRetry={refetch} />}
      {data && people.error && !people.data && <ErrorState error={people.error} onRetry={people.refetch} />}
      <Success>{status}</Success>
      {data && (
        <>
          <StaleBanner show={stale} />
          {open.length === 0 && <Card><Empty title="No classes yet" description="Create a class, then import its roster." /></Card>}
          {open.map((room) => (
            <Card key={room.id}>
              <CardHeader
                title={room.name}
                description={[`Grade ${room.grade}`, room.period].filter(Boolean).join(" · ")}
                actions={
                  <>
                    <Button color="link-color" aria-label={`Edit ${room.name}`} isDisabled={!people.data} onClick={() => { setStatus(""); setForm({ room }); }}>Edit</Button>
                    <Button color="link-destructive" aria-label={`Archive ${room.name}`} onClick={() => ask("archive", room)}>Archive</Button>
                  </>
                }
              />
              <CardBody className="grid gap-5 sm:grid-cols-3">
                <div>
                  <p className="text-sm font-medium text-tertiary">Teachers</p>
                  {room.teachers.length ? (
                    <ul className="mt-1 text-sm text-primary">{room.teachers.map((t) => <li key={t.id}>{t.name}{!t.active && " (no access)"}</li>)}</ul>
                  ) : <p className="mt-1 text-sm font-medium text-warning-primary">No teacher assigned</p>}
                </div>
                <div>
                  <p className="text-sm font-medium text-tertiary">Join code</p>
                  <p className="mt-1 font-mono text-lg font-semibold tracking-widest text-primary">{room.joinCode ?? "None"}</p>
                  <Button color="link-gray" aria-label={`Change code for ${room.name}`} onClick={() => ask("code", room)}>Change code</Button>
                </div>
                <div className="flex flex-col items-start gap-2">
                  <div>
                    <p className="text-sm font-medium text-tertiary">Students</p>
                    <p className="mt-1 text-sm text-primary">{room.students} enrolled, {room.studentsWithPin} with a PIN</p>
                  </div>
                  {room.students > 0 ? <SignInCards classId={room.id} className={room.name} withPin={room.studentsWithPin} onIssued={() => void refetch()} />
                    : <Button color="secondary" href="/admin/rosters">Import roster</Button>}
                </div>
              </CardBody>
            </Card>
          ))}
          {archived.length > 0 && (
            <Card>
              <CardHeader title="Archived" description="Kept for history. Nobody can open these classes." />
              <ul className="divide-y divide-secondary">
                {archived.map((room) => (
                  <li key={room.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm md:px-6">
                    <span className="font-medium text-primary">{room.name}</span>
                    <Badge size="sm" color="gray">Archived {formatDate(room.archivedAt)}</Badge>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}
      {form && people.data && (
        <ClassForm
          room={form.room}
          teachers={people.data.filter((p) => p.role === "teacher" && p.active)}
          onClose={() => setForm(null)}
          onSaved={(saved) => { setStatus(form.room ? `${saved.name} was updated.` : `${saved.name} was created. Its join code is ${saved.joinCode}.`); setForm(null); void refetch(); }}
        />
      )}
      <Modal
        isOpen={confirm !== null}
        onOpenChange={(next) => !next && !busy && setConfirm(null)}
        title={confirm ? CONFIRM[confirm.kind].title : ""}
        description={confirm?.room.name}
        footer={confirm && (
          <>
            <Button color="secondary" onClick={() => setConfirm(null)} isDisabled={busy}>Cancel</Button>
            <Button color={confirm.kind === "archive" ? "primary-destructive" : "primary"} onClick={apply} isLoading={busy} showTextWhileLoading>{CONFIRM[confirm.kind].action}</Button>
          </>
        )}
      >
        <div className="flex flex-col gap-3">
          <p className="text-sm text-tertiary">{confirm && CONFIRM[confirm.kind].body}</p>
          <Failure>{failure}</Failure>
        </div>
      </Modal>
    </>
  );
}
