"use client";

import type { ReactNode } from "react";
import { BarChartSquare02, Home02 } from "@untitledui/icons";
import { AppShell, type NavItem } from "@/components/shell/app-shell";

const NAV: NavItem[] = [
  { href: "/learn", label: "Today", icon: Home02, exact: true },
  { href: "/learn/progress", label: "My progress", icon: BarChartSquare02 },
];

export function StudentShell({ children }: { children: ReactNode }) {
  return <AppShell role="student" nav={NAV}>{children}</AppShell>;
}
