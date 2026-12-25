"use client";

import type { ReactNode } from "react";
import { BarChartSquare02, FileSearch02, GraduationHat01, Settings01, Shield01, Upload01, Users01 } from "@untitledui/icons";
import { AppShell, type NavItem } from "@/components/shell/app-shell";

const NAV: NavItem[] = [
  { href: "/admin", label: "School report", icon: BarChartSquare02, exact: true },
  { href: "/admin/classes", label: "Classes", icon: GraduationHat01 },
  { href: "/admin/rosters", label: "Rosters", icon: Upload01 },
  { href: "/admin/people", label: "People", icon: Users01 },
  { href: "/admin/settings", label: "School settings", icon: Settings01 },
  { href: "/admin/data-requests", label: "Data requests", icon: Shield01 },
  { href: "/admin/audit", label: "Audit log", icon: FileSearch02 },
];

export const AdminShell = ({ children }: { children: ReactNode }) => <AppShell role="school_admin" nav={NAV}>{children}</AppShell>;
