"use client";

import { useState, type FormEvent } from "react";
import { Plus, SearchLg } from "@untitledui/icons";
import { Badge } from "@/components/base/badges/badges";
import { ButtonGroup, ButtonGroupItem } from "@/components/base/button-group/button-group";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/select-native";
import { Table, TableCard } from "@/components/application/table/table";
import { PageHeader } from "@/components/shell/page-header";
import { Modal } from "@/components/ui/overlay";
import { Empty, ErrorState, Loading, StaleBanner } from "@/components/ui/states";
import { STAFF_ROLES, staffBody, type AccessLink, type AdminPerson, type StaffRole } from "@/domain/contracts";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/use-query";
import { ROLE_LABEL } from "./labels";
import { Failure, LinkDialog, Success, issueFor, useAction } from "./parts";
import { PersonPanel } from "./person-panel";

const SIGN_IN = {
  ready: { label: "Ready", color: "success" }, invited: { label: "Invited", color: "blue" }, not_set_up: { label: "Not set up", color: "gray" },
} as const;

function AddStaff({ hasSafety, onClose, onAdded }: { hasSafety: boolean; onClose: () => void; onAdded: (link: AccessLink) => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<StaffRole>("teacher");
  const [invalid, setInvalid] = useState<{ name?: string; email?: string }>({});
  const { busy, failure, run } = useAction();

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = staffBody.safeParse({ name, email, role });
    if (!parsed.success) return setInvalid({ name: issueFor(parsed.error, "name"), email: issueFor(parsed.error, "email") });
    void run(async () => onAdded(await api.addStaff(parsed.data)));
  }

  return (
    <Modal
      isOpen
      onOpenChange={(open) => !open && !busy && onClose()}
      title="Add a staff member"
      description="They get a link to choose their own password."
      footer={
        <>
          <Button color="secondary" onClick={onClose} isDisabled={busy}>Cancel</Button>
          <Button type="submit" form="staff-form" isLoading={busy} showTextWhileLoading>Add and create link</Button>
        </>
      }
    >
      <form id="staff-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Input label="Full name" value={name} onChange={(v) => { setName(v); setInvalid((x) => ({ ...x, name: undefined })); }} isRequired isInvalid={!!invalid.name} hint={invalid.name} validationBehavior="aria" autoComplete="off" />
        <Input label="Work email" type="email" value={email} onChange={(v) => { setEmail(v); setInvalid((x) => ({ ...x, email: undefined })); }} isRequired isInvalid={!!invalid.email} hint={invalid.email} validationBehavior="aria" autoComplete="off" />
        <NativeSelect label="Role" value={role} onChange={(e) => setRole(e.target.value as StaffRole)} options={STAFF_ROLES.filter((r) => r !== "safety" || !hasSafety).map((r) => ({ value: r, label: ROLE_LABEL[r] }))} selectClassName="w-full" />
        <p className="text-sm text-tertiary">
          {hasSafety ? "Safety staff are added by the school's safety team, because they can read restricted cases."
            : role === "safety" ? "You can add the first safety account only. After that the safety team adds its own colleagues and creates their links." : ""}
        </p>
        <Failure>{failure}</Failure>
      </form>
    </Modal>
  );
}

export function People() {
  const { data, error, loading, stale, refetch } = useQuery("admin-people", api.adminPeople);
  const classes = useQuery("admin-classes", api.adminClasses);
  const { data: me } = useQuery("me", api.me);
  const [view, setView] = useState<"students" | "staff">("students");
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState("");
  const [state, setState] = useState("active");
  const [selected, setSelected] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [link, setLink] = useState<AccessLink | null>(null);
  const [status, setStatus] = useState("");

  const staff = view === "staff";
  const className = (person: AdminPerson) => person.classIds.map((id) => classes.data?.find((c) => c.id === id)?.name).filter(Boolean).join(", ");
  const inGroup = (u: AdminPerson) => !group || (staff ? u.role === group : group === "none" ? !u.classIds.length : u.classIds.includes(group));
  const needle = search.trim().toLowerCase();
  const inView = data?.filter((u) => (u.role !== "student") === staff) ?? [];
  const rows = inView.filter((u) => (!state || u.active === (state === "active")) && inGroup(u) && `${u.name} ${u.email ?? ""} ${u.externalId ?? ""}`.toLowerCase().includes(needle));
  const person = data?.find((u) => u.id === selected);
  const open = classes.data?.filter((c) => !c.archivedAt) ?? [];
  const groups: { value: string; label: string }[] = staff
    ? [{ value: "", label: "All roles" }, ...STAFF_ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] }))]
    : [{ value: "", label: "All classes" }, ...open.map((c) => ({ value: c.id, label: c.name })), { value: "none", label: "No class" }];

  return (
    <>
      <PageHeader
        title="People"
        description="Students and staff at your school."
        actions={
          <>
            <Button color="secondary" href="/admin/rosters">Import roster</Button>
            <Button iconLeading={Plus} onClick={() => { setStatus(""); setAdding(true); }}>Add staff</Button>
          </>
        }
      />
      {(loading || (data && classes.loading)) && <Loading label="Loading people" />}
      {error && !data && <ErrorState error={error} onRetry={refetch} />}
      {data && classes.error && !classes.data && <ErrorState error={classes.error} onRetry={classes.refetch} />}
      <Success>{status}</Success>
      {data && classes.data && (
        <>
          <StaleBanner show={stale} />
          <ButtonGroup size="sm" aria-label="Show" selectedKeys={[view]} disallowEmptySelection onSelectionChange={(k) => { setView([...k][0] as typeof view); setGroup(""); }}>
            <ButtonGroupItem id="students">Students</ButtonGroupItem>
            <ButtonGroupItem id="staff">Staff</ButtonGroupItem>
          </ButtonGroup>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <Input label={staff ? "Search by name or email" : "Search by name or student ID"} icon={SearchLg} value={search} onChange={setSearch} className="sm:max-w-xs" />
            <NativeSelect label={staff ? "Role" : "Class"} value={group} onChange={(e) => setGroup(e.target.value)} options={groups} className="sm:max-w-52" selectClassName="w-full" />
            <NativeSelect label="Status" value={state} onChange={(e) => setState(e.target.value)} options={[{ value: "active", label: "Active" }, { value: "inactive", label: "Deactivated" }, { value: "", label: "All" }]} className="sm:max-w-40" selectClassName="w-full" />
          </div>
          <TableCard.Root>
            <TableCard.Header title={staff ? "Staff" : "Students"} badge={`${rows.length} of ${inView.length}`} />
            <Table key={view} aria-label={staff ? "Staff" : "Students"} size="sm">
              <Table.Header>
                <Table.Head id="name" label="Name" isRowHeader />
                <Table.Head id="group" label={staff ? "Role" : "Class"} />
                <Table.Head id="signin" label={staff ? "Password" : "PIN"} />
                <Table.Head id="status" label="Status" />
                <Table.Head id="actions" label="Actions" />
              </Table.Header>
              <Table.Body
                dependencies={[view, classes.data, me?.user.id]}
                renderEmptyState={() => inView.length
                  ? <Empty title="No matching people" description="Change the search or filters." />
                  : <Empty title={staff ? "No staff yet" : "No students yet"} description={staff ? "Add teachers and other staff here." : "Students are added by importing a class roster."} />}
              >
                {rows.map((u) => (
                  <Table.Row key={u.id} id={u.id}>
                    <Table.Cell>
                      <span className="block font-medium text-primary">{u.name}{u.id === me?.user.id && " (you)"}</span>
                      <span className="block">{u.role === "student" ? [u.externalId, u.grade && `Grade ${u.grade}`].filter(Boolean).join(" · ") : u.email}</span>
                    </Table.Cell>
                    <Table.Cell>{staff ? ROLE_LABEL[u.role] : className(u) || "No class"}</Table.Cell>
                    <Table.Cell><Badge size="sm" color={SIGN_IN[u.signIn].color}>{SIGN_IN[u.signIn].label}</Badge></Table.Cell>
                    <Table.Cell><Badge size="sm" color={u.active ? "success" : "gray"}>{u.active ? "Active" : "Deactivated"}</Badge></Table.Cell>
                    <Table.Cell><Button color="link-color" aria-label={`Manage ${u.name}`} onClick={() => { setStatus(""); setSelected(u.id); }}>Manage</Button></Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table>
          </TableCard.Root>
        </>
      )}
      {person && classes.data && (
        <PersonPanel
          key={person.id}
          person={person}
          classes={open}
          own={person.id === me?.user.id}
          onClose={() => setSelected(null)}
          onChanged={async (message) => { setStatus(message); await Promise.all([refetch(), classes.refetch()]); }}
          onLink={(next) => { setSelected(null); setLink(next); void refetch(); }}
        />
      )}
      {adding && (
        <AddStaff
          hasSafety={!!data?.some((u) => u.role === "safety")}
          onClose={() => setAdding(false)}
          onAdded={(next) => { setAdding(false); setView("staff"); setGroup(""); setLink(next); setStatus(`${next.name} was added.`); void refetch(); }}
        />
      )}
      {link && <LinkDialog link={link} onClose={() => setLink(null)} />}
    </>
  );
}
