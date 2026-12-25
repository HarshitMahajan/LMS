import type { Metadata } from "next";
import { Report } from "@/features/admin/report";

export const metadata: Metadata = { title: "School report" };

export default function Page() {
  return <Report />;
}
