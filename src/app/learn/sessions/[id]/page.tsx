import type { Metadata } from "next";
import { SessionScreen } from "@/features/student/session/session-screen";

export const metadata: Metadata = { title: "Session" };

export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SessionScreen key={id} id={id} />;
}
