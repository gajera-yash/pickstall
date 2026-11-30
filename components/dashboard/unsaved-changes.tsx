"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const LEAVE_EVENT = "pickstall:leave";

/**
 * Asks an open editor whether it is fine to go to `href` from code (links are caught by the guard
 * itself). False when the editor has unsaved changes: it then asks the creator and goes there if
 * they choose to leave.
 */
export function canLeaveFor(href: string): boolean {
  return window.dispatchEvent(new CustomEvent(LEAVE_EVENT, { detail: href, cancelable: true }));
}

/**
 * Unsaved-changes guard (DESIGN.md 9.13). While `when` is true, a click on a link to another page
 * asks first in our own dialog; reloading or closing the tab shows the browser's message. The
 * browser's Back button inside the app cannot be stopped this way.
 */
export function UnsavedChangesGuard({ when }: { when: boolean }) {
  const router = useRouter();
  const [leaveTo, setLeaveTo] = useState<string | null>(null);

  useEffect(() => {
    if (!when) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    const onClick = (event: MouseEvent) => {
      // New tabs, downloads and links on this same page do not lose anything.
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
      const url = new URL(link.href, window.location.href);
      // Another site is a full page load, which `beforeunload` covers.
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      event.preventDefault();
      event.stopPropagation();
      setLeaveTo(`${url.pathname}${url.search}${url.hash}`);
    };
    const onLeave = (event: Event) => {
      const href = (event as CustomEvent<string>).detail;
      if (new URL(href, window.location.href).pathname === window.location.pathname) return;
      event.preventDefault();
      setLeaveTo(href);
    };
    window.addEventListener("beforeunload", warn);
    // The capture phase on window runs before Next's own link handler.
    window.addEventListener("click", onClick, true);
    window.addEventListener(LEAVE_EVENT, onLeave);
    return () => {
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("click", onClick, true);
      window.removeEventListener(LEAVE_EVENT, onLeave);
    };
  }, [when]);

  return (
    <Dialog open={leaveTo !== null} onOpenChange={(open) => !open && setLeaveTo(null)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>You have unsaved changes</DialogTitle>
          <DialogDescription>If you leave now, your changes are lost.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          {/* type="button": the guard can sit inside an editor's form. */}
          <Button type="button" variant="ghost" onClick={() => setLeaveTo(null)}>
            Keep editing
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={() => {
              const href = leaveTo;
              setLeaveTo(null);
              if (href) router.push(href);
            }}
          >
            Leave without saving
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Whether a form that sends one `payload` has unsaved changes. Call `markSent` when it is
 * submitted: what was sent becomes the saved version once `state` comes back ok, so typing during
 * a save still counts as unsaved.
 */
export function useUnsavedPayload(payload: string, state: { ok: boolean } | null): { dirty: boolean; markSent: () => void } {
  const [saved, setSaved] = useState(payload);
  const [sent, setSent] = useState(payload);
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    if (state?.ok) setSaved(sent);
  }
  return { dirty: payload !== saved, markSent: () => setSent(payload) };
}
