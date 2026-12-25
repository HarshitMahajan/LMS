"use client";

import { useEffect } from "react";
import { Button } from "@/components/base/buttons/button";
import { PublicPage } from "@/features/public/site-frame";

export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <PublicPage title="Something went wrong" intro="This page could not be shown. Try again, or go back to the home page.">
      <div role="alert" className="flex flex-wrap gap-3">
        <Button onClick={() => retry()}>Try again</Button>
        <Button color="secondary" href="/">Go to the home page</Button>
      </div>
    </PublicPage>
  );
}
