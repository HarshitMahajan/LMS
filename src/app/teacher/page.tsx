import type { Metadata } from "next";
import { ClassList } from "@/features/teacher/class-list";

export const metadata: Metadata = { title: "Classes" };

export default function Page() {
  return <ClassList />;
}
