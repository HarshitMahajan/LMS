import type { ReactNode } from "react";
import { SafetyShell } from "@/features/safety/shell";

export default function Layout({ children }: { children: ReactNode }) {
  return <SafetyShell>{children}</SafetyShell>;
}
