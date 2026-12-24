"use client";

/**
 * components/FeedRefresher.tsx
 *
 * Re-renders the server-fetched supporters feed after a tip. It renders
 * nothing itself: it listens for tipEvents and calls router.refresh(), which
 * re-runs the server components and keeps client state (the tip form and its
 * success screen) as it is.
 */

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { tipEvents } from "@/lib/tipEvents";

/** The indexer needs a few seconds to pick the tip up, so refresh again later. */
const INDEX_DELAY_MS = 6000;

export function FeedRefresher({ slug }: { slug: string }) {
  const router = useRouter();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = tipEvents.subscribe((tip) => {
      if (tip.slug !== slug) return;
      router.refresh();
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), INDEX_DELAY_MS);
    });
    return () => {
      unsubscribe();
      clearTimeout(timer);
    };
  }, [router, slug]);

  return null;
}
