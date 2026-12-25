import type { Metadata } from "next";
import { Contact } from "@/features/public/contact";

export const metadata: Metadata = { title: "Pilot inquiry" };

export default function Page() {
  return <Contact />;
}
