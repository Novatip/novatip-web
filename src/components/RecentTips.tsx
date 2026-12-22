"use client";

/**
 * RecentTips.tsx
 *
 * Live feed of the most recent tips on the creator's dashboard.
 *
 * Polling strategy:
 *   - Normal cadence: every 15 seconds.
 *   - After a successful tip is emitted by TipForm, switch to a fast
 *     polling window (every 3 seconds for up to 30 seconds) so the
 *     indexed entry appears as quickly as possible, then fall back.
 *   - Paused while the tab is hidden (any in-flight request is aborted) and
 *     refreshed immediately on return — see hooks/usePolling.
 *
 * Optimistic updates:
 *   - On tip success an optimistic "confirming…" entry is prepended
 *     immediately so the supporter sees their tip right away.
 *   - Once the indexed version arrives (matched by fromAddress + amount)
 *     the optimistic entry is replaced — no duplicate.
 *   - Once the fast-polling window elapses without a match, the entry
 *     transitions to "unconfirmed" (kept briefly for visibility) rather
 *     than disappearing silently or pulsing forever.
 */

import { useEffect, useState, useCallback, useRef } from "react";
import { analyticsApi } from "@/lib/api";
import { tipEvents, type TipSuccessPayload } from "@/lib/tipEvents";
import { usePolling } from "@/hooks/usePolling";
import { useAbortableRequest } from "@/hooks/useAbortableRequest";
import { shortenAddress } from "@novatip/sdk";
import { formatRawUsdc } from "@/lib/rawAmount";
import { Card, CardHeader, CardTitle } from "@/components/ui/Card";
import { TimeAgo } from "@/components/ui/TimeAgo";
import { timeAgo } from "@/lib/time";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface IndexedTip {
  kind: "indexed";
  id: string;
  fromAddress: string;
  amount: string; // raw stroops string from API
  message: string;
  ledgerAt: string;
}

export interface PendingTip {
  kind: "pending";
  /** Unique client-side id — never collides with real indexed ids. */
  id: string;
  fromAddress: string;
  /** Dollar amount string from TipForm, e.g. "2" */
  displayAmount: string;
  message: string;
  /**
   * Unix timestamp (ms) after which this entry is considered unconfirmed.
   * Set to Date.now() + FAST_WINDOW_MS when the optimistic entry is created.
   */
  expiresAt: number;
}

export interface UnconfirmedTip extends Omit<PendingTip, "kind"> {
  kind: "unconfirmed";
}

export type FeedEntry = IndexedTip | PendingTip | UnconfirmedTip;

// ── Helpers ───────────────────────────────────────────────────────────────────

const STROOPS_PER_USDC = 10_000_000n;
let pendingCounter = 0;

function createPendingId(): string {
  pendingCounter += 1;
  const uuid = typeof crypto !== "undefined" ? crypto.randomUUID?.() : undefined;
  return uuid ? `pending-${uuid}` : `pending-${Date.now()}-${pendingCounter}`;
}

/**
 * Convert a dollar display string (e.g. "5" or "2.50") to raw stroops
 * (1 USDC = 10_000_000 stroops) using integer arithmetic to avoid
 * floating-point drift.
 */
function displayAmountToStroops(display: string): bigint {
  const trimmed = display.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    throw new Error(`Invalid display amount: ${display}`);
  }
  const [integer = "0", fraction = ""] = trimmed.split(".");
  const paddedFraction = fraction.padEnd(7, "0").slice(0, 7);
  return BigInt(integer) * STROOPS_PER_USDC + BigInt(paddedFraction);
}

/** Allowed difference between the browser clock and the ledger close time. */
const CLOCK_SKEW_MS = 60_000;

/**
 * Return true when an indexed tip is the on-chain counterpart of a pending
 * optimistic entry — same sender, a ledger time that is not older than the
 * pending entry (within a small clock difference), AND the raw amount
 * corresponds to the dollar value the user submitted (>= to survive rounding
 * and split scenarios).
 */
export function isMatch(indexed: IndexedTip, pending: PendingTip): boolean {
  if (indexed.fromAddress !== pending.fromAddress) return false;
  // A pending entry is created FAST_WINDOW_MS before it expires. An earlier tip
  // from the same sender cannot be its counterpart, however large it was.
  const createdAt = pending.expiresAt - FAST_WINDOW_MS;
  const ledgerTime = Date.parse(indexed.ledgerAt);
  if (!Number.isNaN(ledgerTime) && ledgerTime < createdAt - CLOCK_SKEW_MS) return false;
  try {
    return BigInt(indexed.amount) >= displayAmountToStroops(pending.displayAmount);
  } catch {
    return false;
  }
}

/**
 * Reconcile pending tips against a fresh indexed list, consuming at most one
 * indexed tip per pending entry so rapid duplicate tips don't clear together.
 */
function partitionPendingTips(
  indexed: IndexedTip[],
  pending: PendingTip[],
): PendingTip[] {
  const claimedIds = new Set<string>();
  const remaining: PendingTip[] = [];

  for (const p of pending) {
    const match = indexed.find((t) => !claimedIds.has(t.id) && isMatch(t, p));
    if (match) {
      claimedIds.add(match.id);
      continue;
    }
    remaining.push(p);
  }

  return remaining;
}

/**
 * Merge a fresh list of indexed tips with any still-pending optimistic entries.
 * Entries whose fast-polling window has elapsed are downgraded to "unconfirmed"
 * so the UI signals a possible indexing delay instead of pulsing forever.
 */
export function mergeWithPending(
  indexed: IndexedTip[],
  pending: PendingTip[],
  now = Date.now(),
): FeedEntry[] {
  const claimedIds = new Set<string>();
  const unconfirmed: UnconfirmedTip[] = [];
  const stillPending: PendingTip[] = [];

  for (const p of pending) {
    const match = indexed.find((t) => !claimedIds.has(t.id) && isMatch(t, p));
    if (match) {
      claimedIds.add(match.id);
      continue;
    }
    if (now > p.expiresAt) {
      unconfirmed.push({ ...p, kind: "unconfirmed" });
    } else {
      stillPending.push(p);
    }
  }

  return [...stillPending, ...unconfirmed, ...indexed];
}

// ── Constants ─────────────────────────────────────────────────────────────────

/** Steady-state poll interval — frequent enough to feel live without hammering the backend. */
export const NORMAL_INTERVAL = 15_000;

/** Poll interval while a tip is awaiting confirmation, so it shows up promptly once indexed. */
export const FAST_INTERVAL = 3_000;

/** How long to keep polling at FAST_INTERVAL after a tip, matching typical ledger-indexing latency. */
export const FAST_WINDOW_MS = 30_000;

/** How long an unconfirmed row stays visible before automatic garbage collection. */
export const UNCONFIRMED_RETENTION_MS = 5 * 60_000;

// ── Component ─────────────────────────────────────────────────────────────────

interface RecentTipsProps {
  jwt: string;
  limit?: number;
}

export function RecentTips({ jwt, limit = 20 }: RecentTipsProps) {
  const {
    data: indexedTips,
    loading,
    error,
    run,
    abort: abortInFlight,
  } = useAbortableRequest<IndexedTip[]>([]);
  const [pendingTips, setPendingTips] = useState<PendingTip[]>([]);
  const [intervalMs, setIntervalMs] = useState(NORMAL_INTERVAL);

  const fastUntilRef = useRef<number | null>(null);
  const previousIndexedIdsRef = useRef<Set<string> | null>(null);
  const announcedTotalRef = useRef(0);
  const [announcement, setAnnouncement] = useState("");

  const fetchTips = useCallback(() => {
    run((signal) =>
      analyticsApi.recent(jwt, limit, { signal }).then((r) => {
        const fresh: IndexedTip[] = r.tips.map((t) => ({ kind: "indexed" as const, ...t }));

        setPendingTips((prev) => partitionPendingTips(fresh, prev));

        if (previousIndexedIdsRef.current !== null) {
          const newCount = fresh.filter((t) => !previousIndexedIdsRef.current!.has(t.id)).length;
          if (newCount > 0) {
            // The running total makes each announcement differ from the last,
            // so the live region changes and is read out every time.
            announcedTotalRef.current += newCount;
            setAnnouncement(
              `${newCount} new tip${newCount !== 1 ? "s" : ""} received (${announcedTotalRef.current} this session)`,
            );
          }
        }
        previousIndexedIdsRef.current = new Set(fresh.map((t) => t.id));

        return fresh;
      }),
    );
  }, [jwt, limit, run]);

  const poll = useCallback(() => {
    const now = Date.now();
    fetchTips();

    // Keep expired entries long enough to render as "unconfirmed", then prune
    // stale rows past UNCONFIRMED_RETENTION_MS.
    setPendingTips((prev) =>
      prev.filter((p) => now - p.expiresAt <= UNCONFIRMED_RETENTION_MS),
    );

    if (fastUntilRef.current !== null && now > fastUntilRef.current) {
      fastUntilRef.current = null;
      setIntervalMs(NORMAL_INTERVAL);
    }
  }, [fetchTips]);

  usePolling(poll, intervalMs, { onHidden: abortInFlight });

  useEffect(() => {
    const unsub = tipEvents.subscribe((payload: TipSuccessPayload) => {
      const now = Date.now();
      const expiresAt = now + FAST_WINDOW_MS;
      const optimistic: PendingTip = {
        kind: "pending",
        id: createPendingId(),
        fromAddress: payload.fromAddress,
        displayAmount: payload.amount,
        message: payload.message,
        expiresAt,
      };

      setPendingTips((prev) => [optimistic, ...prev]);
      fastUntilRef.current = expiresAt;
      fetchTips();
      setIntervalMs(FAST_INTERVAL);
    });
    return unsub;
  }, [fetchTips]);

  const feed: FeedEntry[] = mergeWithPending(indexedTips, pendingTips);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle level={2}>Recent Tips</CardTitle>
          <span className="flex items-center gap-1.5 text-xs text-fg-faint">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-success animate-pulse-slow"
            />
            Live
          </span>
        </div>
      </CardHeader>

      <div aria-live="polite" role="status" className="sr-only">
        {announcement}
      </div>

      {loading && (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="flex items-start gap-3 animate-pulse">
              <div className="h-8 w-8 rounded-full bg-hairline shrink-0" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3.5 w-32 rounded bg-hairline" />
                <div className="h-3 w-48 rounded bg-hairline/50" />
              </div>
              <div className="h-4 w-12 rounded bg-hairline" />
            </div>
          ))}
        </div>
      )}

      {error && (
        <p className="text-sm text-danger mb-3" role="alert">
          {error}
        </p>
      )}

      {!loading && !error && feed.length === 0 && (
        <p className="text-sm text-fg-faint py-4 text-center">
          No tips yet — share your link to get started!
        </p>
      )}

      {!loading && feed.length > 0 && (
        <ul className="space-y-3" aria-label="Recent tips feed">
          {feed.map((entry) =>
            entry.kind === "pending" ? (
              <PendingTipRow key={entry.id} tip={entry} />
            ) : entry.kind === "unconfirmed" ? (
              <UnconfirmedTipRow key={entry.id} tip={entry} />
            ) : (
              <IndexedTipRow key={entry.id} tip={entry} />
            ),
          )}
        </ul>
      )}
    </Card>
  );
}

// ── Row sub-components ────────────────────────────────────────────────────────

function IndexedTipRow({ tip }: { tip: IndexedTip }) {
  return (
    <li className="flex items-start gap-3">
      <div className="h-8 w-8 rounded-full bg-brand-500/20 flex items-center justify-center shrink-0">
        <span className="text-xs">💸</span>
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm text-fg">
          <span className="font-mono text-fg-subtle">{shortenAddress(tip.fromAddress)}</span> tipped{" "}
          <span className="font-semibold text-accent">
            ${formatRawUsdc(tip.amount, 2)} USDC
          </span>
        </p>
        {tip.message && (
          <p className="text-xs text-fg-faint mt-0.5 truncate">&ldquo;{tip.message}&rdquo;</p>
        )}
      </div>
      <TimeAgo iso={tip.ledgerAt} className="text-xs text-fg-dim shrink-0 mt-0.5">
        {timeAgo(tip.ledgerAt)}
      </TimeAgo>
    </li>
  );
}

function PendingTipRow({ tip }: { tip: PendingTip }) {
  return (
    <li className="flex items-start gap-3 opacity-70">
      <div className="h-8 w-8 rounded-full bg-brand-500/20 flex items-center justify-center shrink-0 animate-pulse">
        <span className="text-xs">💸</span>
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm text-fg">
          <span className="font-mono text-fg-subtle">{shortenAddress(tip.fromAddress)}</span> tipped{" "}
          <span className="font-semibold text-accent">${tip.displayAmount} USDC</span>
        </p>
        {tip.message && (
          <p className="text-xs text-fg-faint mt-0.5 truncate">&ldquo;{tip.message}&rdquo;</p>
        )}
      </div>
      <span
        className="text-xs text-warning shrink-0 mt-0.5 flex items-center gap-1"
        aria-label="Tip is being confirmed on-chain"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-warning animate-pulse shrink-0" />
        confirming…
      </span>
    </li>
  );
}

function UnconfirmedTipRow({ tip }: { tip: UnconfirmedTip }) {
  return (
    <li className="flex items-start gap-3 opacity-50">
      <div className="h-8 w-8 rounded-full bg-fg-faint/20 flex items-center justify-center shrink-0">
        <span className="text-xs">💸</span>
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm text-fg">
          <span className="font-mono text-fg-subtle">{shortenAddress(tip.fromAddress)}</span> tipped{" "}
          <span className="font-semibold text-accent">${tip.displayAmount} USDC</span>
        </p>
        {tip.message && (
          <p className="text-xs text-fg-faint mt-0.5 truncate">&ldquo;{tip.message}&rdquo;</p>
        )}
      </div>
      <span
        className="text-xs text-fg-faint shrink-0 mt-0.5 flex items-center gap-1"
        aria-label="Tip could not be confirmed on-chain"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-fg-faint shrink-0" />
        unconfirmed
      </span>
    </li>
  );
}