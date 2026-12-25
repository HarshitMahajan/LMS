import type { Metadata } from "next";
import { PracticeSetScreen } from "@/features/public/practice";

export const metadata: Metadata = { title: "Practice" };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <PracticeSetScreen slug={slug} />;
}
