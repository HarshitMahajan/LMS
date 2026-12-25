import type { Metadata } from "next";
import { Queue } from "@/features/safety/queue";
import { Team } from "@/features/safety/team";

export const metadata: Metadata = { title: "Safety queue" };

export default function Page() {
  return (
    <>
      <Queue />
      <Team />
    </>
  );
}
