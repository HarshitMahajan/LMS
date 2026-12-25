import type { ReactNode } from "react";
import { StudentShell } from "@/features/student/student-shell";

export default function LearnLayout({ children }: { children: ReactNode }) {
  return <StudentShell>{children}</StudentShell>;
}
