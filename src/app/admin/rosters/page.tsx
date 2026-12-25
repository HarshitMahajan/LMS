import type { Metadata } from "next";
import { Rosters } from "@/features/admin/rosters";

export const metadata: Metadata = { title: "Rosters" };

export default function Page() {
  return <Rosters />;
}
