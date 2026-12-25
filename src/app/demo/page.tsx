import type { Metadata } from "next";
import { Demo } from "@/features/public/demo";

export const metadata: Metadata = { title: "Demo" };

export default function Page() {
  return <Demo />;
}
