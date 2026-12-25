import type { Metadata } from "next";
import { LearnerDetailView } from "@/features/teacher/learner-detail";

export const metadata: Metadata = { title: "Learner" };

export default async function Page({ params }: { params: Promise<{ classId: string; studentId: string }> }) {
  const { classId, studentId } = await params;
  return <LearnerDetailView classId={classId} studentId={studentId} />;
}
