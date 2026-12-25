import type { Metadata } from "next";
import { Settings } from "@/features/admin/settings";

export const metadata: Metadata = { title: "School settings" };

export default function Page() {
  return <Settings />;
}
