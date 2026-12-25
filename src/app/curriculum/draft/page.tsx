import type { Metadata } from "next";
import { DraftScreen } from "@/features/curriculum/draft";

export const metadata: Metadata = { title: "Curriculum draft" };

export default function Page() {
  return <DraftScreen />;
}
