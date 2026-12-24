/**
 * components/ui/TimeAgo.tsx
 *
 * Wraps an already-formatted relative time label ("3h ago") in a <time>
 * element carrying the machine-readable ISO timestamp, with a title showing
 * the absolute local time on hover — reconciling a tip against a wallet or a
 * block explorer needs the actual time, not just how long ago it happened.
 */

"use client";

import { useEffect, useState } from "react";
import { formatAbsoluteTime } from "@/lib/time";

interface TimeAgoProps {
  /** ISO 8601 timestamp this label is relative to. */
  iso: string;
  /** The already-formatted relative label, e.g. "3h ago". */
  children: string;
  className?: string;
}

export function TimeAgo({ iso, children, className }: TimeAgoProps) {
  // Formatted after mount so the tooltip uses the visitor's locale and time
  // zone, not the server's, and the first client render matches the server HTML.
  const [title, setTitle] = useState<string | undefined>(undefined);
  useEffect(() => {
    setTitle(formatAbsoluteTime(iso));
  }, [iso]);

  return (
    <time dateTime={iso} title={title} className={className}>
      {children}
    </time>
  );
}
