"use client";

/**
 * Leaderboard.tsx
 *
 * Displays the top supporters ranked by total USDC sent.
 * Fetches on mount and re-fetches whenever a tip succeeds (via tipEvents).
 */

import { useCallback, useEffect, useRef } from "react";
import { analyticsApi } from "@/lib/api";
import { tipEvents, type TipSuccessPayload } from "@/lib/tipEvents";
import { useAbortableRequest } from "@/hooks/useAbortableRequest";
import { shortenAddress } from "@novatip/sdk";
import { formatRawUsdc } from "@/lib/rawAmount";
import { Card, CardHeader, CardTitle } from "@/components/ui/Card";
import { CopyAddressButton } from "@/components/CopyAddressButton";
import { ErrorPanel } from "@/components/ui/ErrorPanel";
import { cn } from "@/lib/utils";

interface Supporter {
  fromAddress: string;
  tipCount: number;
  totalAmountRaw: string;
}

const MEDALS = ["🥇", "🥈", "🥉"] as const;
const REFETCH_COALESCE_MS = 400;

interface LeaderboardProps {
  jwt: string;
  limit?: number;
  /**
   * Slug of the creator this leaderboard belongs to. When set, tip events
   * for other creators on the same page are ignored instead of triggering
   * a refetch.
   */
  slug?: string;
}

export function Leaderboard({ jwt, limit = 10, slug }: LeaderboardProps) {
  const { data, loading, error, run } = useAbortableRequest<Supporter[]>([]);
  const supporters = data ?? [];
  const lastEventFetchRef = useRef<number>(0);

  const fetchSupporters = useCallback(() => {
    run((signal) =>
      analyticsApi
        .topSupporters(jwt, limit, { signal })
        .then((r) => r.supporters),
    );
  }, [jwt, limit, run]);

  // Initial fetch
  useEffect(() => {
    fetchSupporters();
  }, [fetchSupporters]);

  // Re-fetch whenever a tip succeeds — gives the leaderboard a chance to
  // update without waiting for a page reload. Ignore tips for other
  // creators so a shared page session doesn't trigger needless requests.
  useEffect(() => {
    const unsub = tipEvents.subscribe((payload: TipSuccessPayload) => {
      if (slug && payload.slug !== slug) return;

      const now = Date.now();
      if (now - lastEventFetchRef.current < REFETCH_COALESCE_MS) return;
      lastEventFetchRef.current = now;

      fetchSupporters();
    });
    return unsub;
  }, [fetchSupporters, slug]);

  return (
    <Card>
      <CardHeader>
        <CardTitle level={2}>Top Supporters</CardTitle>
      </CardHeader>

      {loading && supporters.length === 0 && (
        <div className="space-y-3" aria-busy="true">
          {[1, 2, 3].map((i) => (
            <div key={i} className="flex items-center gap-3 animate-pulse">
              <div className="h-8 w-8 rounded-full bg-hairline shrink-0" />
              <div className="h-4 flex-1 rounded bg-hairline" />
              <div className="h-4 w-16 rounded bg-hairline shrink-0" />
            </div>
          ))}
        </div>
      )}

      {/* Non-blocking error notice — shown above the list so stale data remains visible */}
      {error && (
        <div className="mb-3">
          <ErrorPanel message={error} onRetry={fetchSupporters} retrying={loading} />
        </div>
      )}

      {!loading && !error && supporters.length === 0 && (
        <p className="py-4 text-center text-sm text-fg-faint">
          No supporters yet — share your tip link!
        </p>
      )}

      {supporters.length > 0 && (
        <ol
          className={cn("space-y-2", loading && "opacity-75 transition-opacity")}
          aria-label="Top supporters leaderboard"
        >
          {supporters.map((s, i) => (
            <SupporterRow key={s.fromAddress} supporter={s} rank={i} />
          ))}
        </ol>
      )}
    </Card>
  );
}

// ── Row ───────────────────────────────────────────────────────────────────────

interface SupporterRowProps {
  supporter: Supporter;
  rank: number;
}

function SupporterRow({ supporter, rank }: SupporterRowProps) {
  const medal = rank < MEDALS.length ? MEDALS[rank] : undefined;

  return (
    <li
      className={cn(
        "flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors",
        rank === 0
          ? "border border-warning/20 bg-warning/10"
          : "hover:bg-surface-strong",
      )}
    >
      {/* Rank. The medal is decoration on top of the rank, so it is hidden from
          assistive technology — otherwise the first row announces both the
          label and the emoji, e.g. "Rank 1, first place medal". */}
      <span
        className="w-6 shrink-0 text-center text-sm tabular-nums"
        aria-label={`Rank ${rank + 1}`}
      >
        <span aria-hidden="true">
          {medal ?? (
            <span className="font-mono text-xs text-fg-dim">{rank + 1}</span>
          )}
        </span>
      </span>

      {/* Address + copy control */}
      <span className="flex min-w-0 flex-1 items-center gap-1.5">
        <span
          className="truncate font-mono text-sm text-fg-muted"
          title={supporter.fromAddress}
        >
          {shortenAddress(supporter.fromAddress)}
        </span>
        <CopyAddressButton address={supporter.fromAddress} />
      </span>

      {/* Tip count */}
      <span className="hidden shrink-0 text-xs text-fg-faint tabular-nums sm:block">
        {supporter.tipCount} tip{supporter.tipCount !== 1 ? "s" : ""}
      </span>

      {/* Amount */}
      <span className="shrink-0 text-sm font-semibold text-accent tabular-nums">
        ${formatRawUsdc(supporter.totalAmountRaw, 2)}
      </span>
    </li>
  );
}
