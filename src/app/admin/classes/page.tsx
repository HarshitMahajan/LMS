import type { Metadata } from "next";
import { Classes } from "@/features/admin/classes";

export const metadata: Metadata = { title: "Classes" };

export default function Page() {
  return <Classes />;
}
