import type { ReactNode } from "react";
import { CurriculumShell } from "@/features/curriculum/shell";

export default function Layout({ children }: { children: ReactNode }) {
  return <CurriculumShell>{children}</CurriculumShell>;
}
