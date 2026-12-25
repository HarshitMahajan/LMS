import type { Metadata } from "next";
import { LearnerSummary } from "@/features/teacher/learner-summary";

export const metadata: Metadata = { title: "Learner summary" };

export default async function Page({ params }: { params: Promise<{ classId: string; studentId: string }> }) {
  const { classId, studentId } = await params;
  return <LearnerSummary classId={classId} studentId={studentId} />;
}
