import type { Metadata } from "next";
import { safeNext } from "@/features/auth/paths";
import { SignIn } from "@/features/public/sign-in";
import { demoEnabled } from "@/server/auth";
import { refreshDemo, demoLocked } from "@/server/demo";
import { googleEnabled } from "@/server/google";
import { canEmailResets } from "@/server/services/sign-in";

export const metadata: Metadata = { title: "Sign in" };

export default async function Page({ searchParams }: PageProps<"/sign-in">) {
  const { next, error } = await searchParams;
  await refreshDemo();
  return (
    <SignIn
      next={safeNext(next)}
      error={typeof error === "string" ? error : null}
      demo={demoEnabled() && !demoLocked()}
      google={googleEnabled()}
      canEmailResets={canEmailResets()}
    />
  );
}
