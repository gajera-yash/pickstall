"use client";

import type { ReactNode } from "react";

/**
 * The Website layout's phone menu (D-147): a <details>, so it opens without JavaScript. With
 * JavaScript, choosing a link closes it, so it does not cover the section the visitor jumps to.
 */
export function WebsiteMenu({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <details
      className={className}
      onClick={(event) => {
        if (event.target instanceof Element && event.target.closest("a")) event.currentTarget.open = false;
      }}
    >
      {children}
    </details>
  );
}
