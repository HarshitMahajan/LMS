import type { Metadata } from "next";
import { SetPassword } from "@/features/auth/set-password";

export const metadata: Metadata = { title: "Set up your account", robots: { index: false } };

export default function Page() {
  return <SetPassword purpose="invite" />;
}
