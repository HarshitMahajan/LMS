import type { Metadata } from "next";
import { PracticeIndexScreen } from "@/features/public/practice";

export const metadata: Metadata = { title: "Free practice" };

export default function Page() {
  return <PracticeIndexScreen />;
}
