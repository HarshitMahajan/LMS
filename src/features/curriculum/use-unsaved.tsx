"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/base/buttons/button";
import { Modal } from "@/components/ui/overlay";

/** The part of the Navigation API used here. Browsers without it still warn on links, reload and closing the tab. */
interface TraverseEvent extends Event { navigationType: string; destination: { key: string } }
interface Navigation extends EventTarget { traverseTo: (key: string) => unknown }

/** Asks before unsaved work is lost: closing or reloading the tab, following a link, or going back. Render `guard` on the page. */
export function useUnsaved(dirty: boolean) {
  const router = useRouter();
  const leaving = useRef(false);
  const [leave, setLeave] = useState<{ go: () => void } | null>(null);

  useEffect(() => {
    if (!dirty) return;
    leaving.current = false;
    const onUnload = (event: BeforeUnloadEvent) => { if (!leaving.current) event.preventDefault(); };
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (!link?.href || link.target === "_blank" || link.hasAttribute("download") || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const url = new URL(link.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      event.preventDefault();
      event.stopPropagation();
      setLeave({ go: () => router.push(url.pathname + url.search) });
    };
    const navigation = (window as unknown as { navigation?: Navigation }).navigation;
    const onNavigate = (event: Event) => {
      const { navigationType, destination, cancelable } = event as TraverseEvent;
      if (leaving.current || navigationType !== "traverse" || !cancelable) return;
      event.preventDefault();
      setLeave({ go: () => navigation!.traverseTo(destination.key) });
    };
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("click", onClick, true);
    navigation?.addEventListener("navigate", onNavigate);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("click", onClick, true);
      navigation?.removeEventListener("navigate", onNavigate);
    };
  }, [dirty, router]);

  const guard = leave && (
    <Modal
      isOpen
      onOpenChange={(open) => { if (!open) setLeave(null); }}
      title="Leave without saving?"
      footer={(
        <>
          <Button color="secondary" onClick={() => setLeave(null)}>Stay here</Button>
          <Button color="primary-destructive" onClick={() => { leaving.current = true; setLeave(null); leave.go(); }}>Leave and lose changes</Button>
        </>
      )}
    >
      <p className="text-sm text-secondary">Your changes to this skill are not saved yet.</p>
    </Modal>
  );
  return guard;
}
