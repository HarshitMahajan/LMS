import type { Metadata } from "next";
import { Button } from "@/components/base/buttons/button";
import { PublicPage } from "@/features/public/site-frame";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <PublicPage title="Page not found" intro="The address may be mistyped, or the page has moved.">
      <div className="flex flex-wrap gap-3">
        <Button href="/">Go to the home page</Button>
        <Button color="secondary" href="/sign-in">Sign in</Button>
      </div>
    </PublicPage>
  );
}
