import type { Metadata } from "next";
import { Accessibility } from "@/features/public/accessibility";

export const metadata: Metadata = { title: "Accessibility (draft)" };

export default function Page() {
  return <Accessibility />;
}
