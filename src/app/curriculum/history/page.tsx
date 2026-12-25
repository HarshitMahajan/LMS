import type { Metadata } from "next";
import { History } from "@/features/curriculum/history";

export const metadata: Metadata = { title: "Publish history" };

export default function Page() {
  return <History />;
}
