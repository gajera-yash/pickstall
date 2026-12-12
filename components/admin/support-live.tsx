"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { teamPulseAction } from "@/lib/support/admin-actions";

/** How often an open chat checks for new messages, and how often the inbox does. */
const CHAT_MS = 3_000;
const INBOX_MS = 10_000;

/**
 * Live admin support (D-163): a cheap "anything new?" check while the tab is visible. When a chat
 * (or, without `threadId`, any chat) gets a message or changes state, the page reloads its data.
 * `stamp` is the state the page was rendered with, so a change while the tab was hidden still counts.
 */
export function SupportLive({ threadId, stamp }: { threadId?: string; stamp: string | null }) {
  const router = useRouter();
  const lastStamp = useRef(stamp);
  useEffect(() => {
    lastStamp.current = stamp;
  }, [stamp]);

  useEffect(() => {
    let busy = false;
    const tick = async () => {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const pulse = await teamPulseAction(threadId ? { threadId } : {});
        if (!pulse.ok || pulse.data.stamp === null || pulse.data.stamp === lastStamp.current) return;
        lastStamp.current = pulse.data.stamp;
        router.refresh();
      } finally {
        busy = false;
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), threadId ? CHAT_MS : INBOX_MS);
    const onVisible = () => {
      if (!document.hidden) void tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [threadId, router]);

  return null;
}
