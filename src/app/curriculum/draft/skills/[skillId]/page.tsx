import type { Metadata } from "next";
import { SkillEditor } from "@/features/curriculum/skill-editor";

export const metadata: Metadata = { title: "Edit skill" };

export default async function Page({ params }: { params: Promise<{ skillId: string }> }) {
  const { skillId } = await params;
  return <SkillEditor key={skillId} skillId={skillId} />;
}
