import type { Metadata } from "next";
import { SetPassword } from "@/features/auth/set-password";

export const metadata: Metadata = { title: "Set a new password", robots: { index: false } };

export default function Page() {
  return <SetPassword purpose="reset" />;
}
