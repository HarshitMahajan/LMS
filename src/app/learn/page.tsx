import type { Metadata } from "next";
import { TodayScreen } from "@/features/student/today";

export const metadata: Metadata = { title: "Today" };

export default function TodayPage() {
  return <TodayScreen />;
}
