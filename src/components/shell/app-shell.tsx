"use client";

import { useEffect, useState, type FC, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut01, Menu02 } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { ButtonUtility } from "@/components/base/buttons/button-utility";
import { NativeSelect } from "@/components/base/select/select-native";
import { Logo } from "@/components/shell/logo";
import { Slideout } from "@/components/ui/overlay";
import { ErrorState, Loading } from "@/components/ui/states";
import type { Me } from "@/domain/contracts";
import type { Role } from "@/domain/enums";
import { ResetDemo } from "@/features/auth/reset-demo";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/use-query";
import { cx } from "@/utils/cx";

export interface NavItem { href: string; label: string; icon: FC<{ className?: string }>; exact?: boolean }

const HOME: Record<Role, string> = { student: "/learn", teacher: "/teacher", school_admin: "/admin", curriculum: "/curriculum", safety: "/safety" };
export const homeFor = (role: Role) => HOME[role];

function Nav({ items, pathname, onNavigate }: { items: NavItem[]; pathname: string; onNavigate?: () => void }) {
  return (
    <nav aria-label="Primary" className="flex flex-col gap-0.5">
      {items.map(({ href, label, icon: Icon, exact }) => {
        const current = exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={current ? "page" : undefined}
            className={cx(
              "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-semibold outline-brand focus-visible:outline-2",
              current ? "bg-active text-secondary_hover" : "text-secondary hover:bg-primary_hover",
            )}
          >
            <Icon className="size-5 text-fg-quaternary" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

const VIEWS: { value: Role; label: string }[] = [
  { value: "student", label: "Student" }, { value: "teacher", label: "Teacher" }, { value: "school_admin", label: "School admin" },
  { value: "curriculum", label: "Curriculum staff" }, { value: "safety", label: "Safety staff" },
];

/** Demo school only: opens the product as the first synthetic person with another role. */
function RoleSwitch({ role }: { role: Role }) {
  const [target, setTarget] = useState(role);
  const [failure, setFailure] = useState("");
  const [resetting, setResetting] = useState(false);
  async function change(next: Role) {
    setTarget(next);
    setFailure("");
    try {
      const person = (await api.demoUsers()).find((user) => user.active && user.role === next);
      if (!person) throw new Error("No demo person has that role. Reset the demo data.");
      await api.demoLogin(person.id);
      // A full page load, so nothing fetched as the previous person stays around.
      window.location.assign(homeFor(next));
    } catch (e) {
      setFailure(e instanceof Error ? e.message : "Could not switch.");
      setTarget(role);
    }
  }
  return (
    <div>
      <NativeSelect label="View as" size="sm" value={target} options={VIEWS} disabled={target !== role} onChange={(e) => void change(e.target.value as Role)} />
      <p role="alert" className="text-sm text-error-primary">{failure}</p>
      <Button color="link-gray" size="sm" className="mt-3" onClick={() => setResetting(true)}>Reset demo data</Button>
      <ResetDemo isOpen={resetting} onOpenChange={setResetting} onDone={() => window.location.assign(homeFor(role))} />
    </div>
  );
}

function Account({ me }: { me: Me }) {
  const router = useRouter();
  return (
    <div className="flex flex-col gap-4 border-t border-secondary pt-4">
      {me.demo && <RoleSwitch role={me.user.role} />}
      <div className="flex items-center justify-between gap-3">
        <Link href="/account" className="min-w-0 rounded-md outline-brand focus-visible:outline-2">
          <span className="sr-only">Account: </span>
          <span className="block truncate text-sm font-semibold text-primary">{me.user.name}</span>
          <span className="block truncate text-sm text-tertiary">{me.schoolName}</span>
        </Link>
        <ButtonUtility
          icon={LogOut01}
          color="tertiary"
          tooltip="Sign out"
          onClick={async () => {
            await api.logout();
            router.push("/sign-in");
          }}
        />
      </div>
    </div>
  );
}

/** Signed-in frame. Enforces the role on the client for navigation; the API enforces it for data. */
export function AppShell({ role, nav, children }: { role: Role; nav: NavItem[] | ((me: Me) => NavItem[]); children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { data: me, error, refetch } = useQuery("me", api.me);

  useEffect(() => {
    if (error?.status === 401) router.replace(`/sign-in?next=${encodeURIComponent(pathname)}`);
    else if (me && me.user.role !== role) router.replace(homeFor(me.user.role));
  }, [me, error, pathname, role, router]);

  if (error) return <main className="p-6"><ErrorState error={error} onRetry={refetch} /></main>;
  if (!me || me.user.role !== role) return <main className="mx-auto max-w-3xl p-6"><Loading /></main>;

  const items = typeof nav === "function" ? nav(me) : nav;
  return (
    <div className="min-h-dvh bg-primary lg:flex">
      <a href="#main" className="sr-only rounded-lg bg-primary px-4 py-2 text-sm font-semibold focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:ring-2 focus:ring-brand">Skip to content</a>
      <aside className="sticky top-0 hidden h-dvh w-70 shrink-0 flex-col justify-between border-r border-secondary px-4 py-6 lg:flex print:hidden">
        <div className="flex flex-col gap-6">
          <div className="px-2"><Logo /></div>
          <Nav items={items} pathname={pathname} />
        </div>
        <Account me={me} />
      </aside>
      <header className="flex items-center justify-between border-b border-secondary px-4 py-3 lg:hidden print:hidden">
        <Logo />
        <ButtonUtility icon={Menu02} color="tertiary" tooltip="Open menu" onClick={() => setOpen(true)} />
      </header>
      <Slideout isOpen={open} onOpenChange={setOpen} title="Menu" footer={<div className="w-full"><Account me={me} /></div>}>
        <Nav items={items} pathname={pathname} onNavigate={() => setOpen(false)} />
      </Slideout>
      <main id="main" className="min-w-0 flex-1">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-6 md:px-8 md:py-8">{children}</div>
      </main>
    </div>
  );
}
