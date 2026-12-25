import type { Metadata } from "next";
import { ReportsView } from "@/features/teacher/reports-view";

export const metadata: Metadata = { title: "Class report" };

export default async function Page({ params }: { params: Promise<{ classId: string }> }) {
  const { classId } = await params;
  return <ReportsView classId={classId} />;
}
