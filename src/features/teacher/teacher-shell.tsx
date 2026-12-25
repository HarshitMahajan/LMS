"use client";

import type { ReactNode } from "react";
import { useParams } from "next/navigation";
import { BarChart01, HomeLine, PlusSquare, Users01, UsersPlus } from "@untitledui/icons";
import { AppShell } from "@/components/shell/app-shell";
import { classPath } from "./shared";

export function TeacherShell({ children }: { children: ReactNode }) {
  const params = useParams<{ classId?: string }>();
  return (
    <AppShell
      role="teacher"
      nav={(me) => {
        const classId = params.classId ?? me.user.classIds[0];
        const classes = { href: "/teacher", label: "Classes", icon: HomeLine, exact: true };
        if (!classId) return [classes];
        const base = classPath(classId);
        return [
          ...(me.user.classIds.length > 1 ? [classes] : []),
          { href: base, label: "Class overview", icon: Users01, exact: true },
          { href: `${base}/assign`, label: "Assign", icon: PlusSquare },
          { href: `${base}/groups`, label: "Groups", icon: UsersPlus },
          { href: `${base}/reports`, label: "Reports", icon: BarChart01 },
        ];
      }}
    >
      {children}
    </AppShell>
  );
}
