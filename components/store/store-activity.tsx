"use client";

import Link from "next/link";
import { useEffect, type ComponentProps } from "react";

import { STORE_STATS_PATH } from "@/lib/store-stats/path";
import type { StoreStatInput } from "@/lib/store-stats/rules";

// Store views and Buy clicks (D-144). No cookie, id or browser storage: each message only says which
// public page it was. Sending happens in the background and can never slow or break the page.

function send(stat: StoreStatInput) {
  try {
    if ((navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl) return;
    navigator.sendBeacon(STORE_STATS_PATH, JSON.stringify(stat));
  } catch {
    // Not supported or blocked: this one is not counted.
  }
}

/** Counts one view when the page is really on screen. Renders nothing. */
export function StoreView({ store, product }: { store: string; product?: string }) {
  useEffect(() => {
    const count = () => send(product ? { event: "product_view", store, product } : { event: "store_view", store });
    // A page opened in a background tab or loaded ahead of time counts only once it is seen.
    const whenSeen = () => {
      if (document.visibilityState !== "visible") return;
      document.removeEventListener("visibilitychange", whenSeen);
      count();
    };
    // The timer is cancelled by React's extra development run, so a view is never counted twice.
    const timer = window.setTimeout(() => {
      document.addEventListener("visibilitychange", whenSeen);
      whenSeen();
    }, 0);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", whenSeen);
    };
  }, [store, product]);
  return null;
}

/** A link to checkout that also counts the Buy click. It works the same when counting fails. */
export function BuyLink({ store, product, onClick, onAuxClick, ...props }: ComponentProps<typeof Link> & { store: string; product: string }) {
  const count = () => send({ event: "buy_click", store, product });
  return (
    <Link
      {...props}
      onClick={(event) => {
        // The second click of a double click is the same press.
        if (event.detail <= 1) count();
        onClick?.(event);
      }}
      onAuxClick={(event) => {
        if (event.button === 1) count(); // middle click: checkout in a new tab
        onAuxClick?.(event);
      }}
    />
  );
}
