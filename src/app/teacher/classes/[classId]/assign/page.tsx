import type { Metadata } from "next";
import { AssignView } from "@/features/teacher/assign-form";

export const metadata: Metadata = { title: "Assign work" };

export default async function Page({ params, searchParams }: {
  params: Promise<{ classId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ classId }, query] = await Promise.all([params, searchParams]);
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const preset = {
    type: one(query.type), skillId: one(query.skill), startHere: one(query.start) === "here",
    studentIds: one(query.students)?.split(",").filter(Boolean) ?? [],
  };
  return <AssignView classId={classId} preset={preset} />;
}
