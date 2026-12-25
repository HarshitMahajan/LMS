import type { Metadata } from "next";
import { Release } from "@/features/curriculum/release";

export const metadata: Metadata = { title: "Curriculum" };

export default function Page() {
  return <Release />;
}
