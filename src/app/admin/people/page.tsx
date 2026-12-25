import type { Metadata } from "next";
import { People } from "@/features/admin/people";

export const metadata: Metadata = { title: "People" };

export default function Page() {
  return <People />;
}
