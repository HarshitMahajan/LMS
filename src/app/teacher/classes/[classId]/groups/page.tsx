import type { Metadata } from "next";
import { GroupsView } from "@/features/teacher/groups-view";

export const metadata: Metadata = { title: "Suggested groups" };

export default async function Page({ params }: { params: Promise<{ classId: string }> }) {
  const { classId } = await params;
  return <GroupsView classId={classId} />;
}
