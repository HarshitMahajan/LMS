"use client";

import type { ReactNode } from "react";
import { Shield01 } from "@untitledui/icons";
import { AppShell, type NavItem } from "@/components/shell/app-shell";

const NAV: NavItem[] = [{ href: "/safety", label: "Case queue", icon: Shield01 }];

export const SafetyShell = ({ children }: { children: ReactNode }) => <AppShell role="safety" nav={NAV}>{children}</AppShell>;
