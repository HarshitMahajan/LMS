import type { Metadata } from "next";
import { SkillDetail } from "@/features/curriculum/skill";

export const metadata: Metadata = { title: "Skill review" };

export default async function Page({ params }: { params: Promise<{ skillId: string }> }) {
  const { skillId } = await params;
  return <SkillDetail skillId={skillId} />;
}
