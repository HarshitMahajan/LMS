"use client";

import type { ReactNode } from "react";
import { BookOpen01, ClockRewind, Edit05 } from "@untitledui/icons";
import { AppShell, type NavItem } from "@/components/shell/app-shell";

const NAV: NavItem[] = [
  { href: "/curriculum", label: "Published release", icon: BookOpen01, exact: true },
  { href: "/curriculum/draft", label: "Draft", icon: Edit05 },
  { href: "/curriculum/history", label: "Publish history", icon: ClockRewind },
];

export const CurriculumShell = ({ children }: { children: ReactNode }) => <AppShell role="curriculum" nav={NAV}>{children}</AppShell>;
