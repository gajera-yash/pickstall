"use client";

import { useSyncExternalStore } from "react";

const noSubscribe = () => () => undefined;

// dateStyle/timeStyle cannot be combined with timeZoneName, so the parts are listed one by one.
const PARTS: Intl.DateTimeFormatOptions = { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" };

/**
 * A date and time in the viewer's own time zone. The server has no time zone for the creator, so it
 * renders UTC; the browser shows its local time (with the zone name). Hydration matches, because the
 * server snapshot is the UTC text.
 */
export function LocalDateTime({ date }: { date: Date | string | null }) {
  const time = date ? new Date(date).getTime() : null;
  const text = useSyncExternalStore(
    noSubscribe,
    () => (time === null ? "" : new Intl.DateTimeFormat("en", { ...PARTS, timeZoneName: "short" }).format(time)),
    () => (time === null ? "" : new Intl.DateTimeFormat("en", { ...PARTS, timeZone: "UTC", timeZoneName: "short" }).format(time)),
  );
  if (time === null) return null;
  return <time dateTime={new Date(time).toISOString()}>{text}</time>;
}
