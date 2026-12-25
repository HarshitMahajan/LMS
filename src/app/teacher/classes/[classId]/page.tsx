import type { Metadata } from "next";
import { ClassOverview } from "@/features/teacher/class-overview";

export const metadata: Metadata = { title: "Class overview" };

export default async function Page({ params }: { params: Promise<{ classId: string }> }) {
  const { classId } = await params;
  return <ClassOverview classId={classId} />;
}
