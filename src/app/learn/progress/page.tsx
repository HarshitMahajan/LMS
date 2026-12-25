import type { Metadata } from "next";
import { ProgressScreen } from "@/features/student/progress";

export const metadata: Metadata = { title: "My progress" };

export default function ProgressPage() {
  return <ProgressScreen />;
}
