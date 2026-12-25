import type { Metadata } from "next";
import { Privacy } from "@/features/public/privacy";

export const metadata: Metadata = { title: "Privacy (draft)" };

export default function Page() {
  return <Privacy />;
}
