"use client";

/**
 * app/dashboard/history/page.tsx
 *
 * Full paginated tip history for the creator dashboard.
 * Shows all received tips in reverse chronological order with
 * sender address, amount, message, and ledger timestamp.
 */

import { useEffect, useState, useCallback, useRef } from "react";
import { useWallet } from "@/contexts/WalletContext";
import { analyticsApi, creatorApi, ApiError, RECENT_TIPS_MAX_LIMIT } from "@/lib/api";
import { shortenAddress } from "@novatip/sdk";
import { formatRawUsdc } from "@/lib/rawAmount";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { ErrorPanel } from "@/components/ui/ErrorPanel";
import { TimeAgo } from "@/components/ui/TimeAgo";
import { cn } from "@/lib/utils";
import { timeAgo } from "@/lib/time";
import { getExplorerUrl, getTxExplorerUrl } from "@/lib/explorer";

/**
 * One message cell. A message is truncated to a single line by default; the
 * full text is available as a tooltip (title) and the cell toggles open on
 * click, Enter or Space — a native button, so touch and keyboard users can
 * read it too.
 */
function MessageCell({
  message,
  hidden,
  onToggleHidden,
}: {
  message: string;
  hidden: boolean;
  onToggleHidden: () => void;
}) {
  const [expanded, setExpanded] = useState(false);

  if (!message) {
    return (
      <span role="cell" className="order-last col-span-3 text-sm text-fg-dim italic sm:order-none sm:col-span-4">
        No message
      </span>
    );
  }

  return (
    <span role="cell" className="order-last col-span-3 min-w-0 text-sm sm:order-none sm:col-span-4">
      <button
        type="button"
        title={message}
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
        className={cn(
          "block w-full text-left text-fg-muted rounded",
          "focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/50",
          expanded ? "whitespace-pre-wrap break-words" : "truncate",
        )}
      >
        {message}
      </button>
      <button
        type="button"
        onClick={onToggleHidden}
        className="text-xs text-fg-subtle hover:text-accent underline"
      >
        {hidden ? "Unhide" : "Hide"}
      </button>
      {hidden && <span className="ml-2 text-xs text-fg-faint">Hidden from your page</span>}
    </span>
  );
}

/**
 * One sender cell. The shortened address links to the account on the block
 * explorer; on a network the explorer doesn't serve (getExplorerUrl returns
 * null) it stays plain text.
 */
function SenderCell({ address }: { address: string }) {
  const explorerUrl = getExplorerUrl(address);

  return (
    <span role="cell" className="min-w-0 font-mono text-sm text-fg-muted truncate sm:col-span-4">
      {explorerUrl ? (
        <a
          href={explorerUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="hover:text-accent transition-colors underline decoration-dotted underline-offset-2"
        >
          {shortenAddress(address)}
        </a>
      ) : (
        shortenAddress(address)
      )}
    </span>
  );
}

interface Tip {
  id: string;
  fromAddress: string;
  amount: string;
  message: string;
  ledgerAt: string;
  messageHidden?: boolean;
  txHash?: string;
}

/** Link to the tip's transaction; nothing without a hash or an explorer page. */
function TxLink({ txHash }: { txHash?: string }) {
  const url = txHash ? getTxExplorerUrl(txHash) : null;
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="block text-xs text-fg-subtle hover:text-accent underline decoration-dotted"
    >
      View transaction
    </a>
  );
}

// Every request asks for one page, never the running total, so it stays
// within the backend's cap however far back the creator scrolls.
const PAGE_SIZE = Math.min(20, RECENT_TIPS_MAX_LIMIT);

export default function HistoryPage() {
  const { jwt } = useWallet();
  const [tips, setTips] = useState<Tip[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);
  // True only while a *later* page is in flight, so the button can say so
  // without the initial page load also flipping its label.
  const [loadingMore, setLoadingMore] = useState(false);
  // Announced politely after a page lands. Focus stays on the button, so this
  // is the only signal a screen reader user gets that rows were appended.
  const [announcement, setAnnouncement] = useState("");

  const abortControllerRef = useRef<AbortController | null>(null);

  // Mirrors `tips` so a landed page can be deduplicated and counted without
  // reading state inside a setState updater. React queues updaters rather than
  // running them synchronously, so a count assigned inside one is still zero
  // on the next line — which made the announcement always say "0 more tips".
  const tipsRef = useRef<Tip[]>([]);
  // Cursor for the next older page, from the last response's `nextCursor`.
  const nextCursorRef = useRef<string | null>(null);

  // Each call fetches one page starting after the rows already shown and
  // appends it, so a load more costs one page rather than the whole history,
  // and existing rows are never replaced.
  const fetchPage = useCallback(
    (cursor: string | null) => {
      if (!jwt) return;

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setLoading(true);
      if (cursor) setLoadingMore(true);
      analyticsApi
        .recent(jwt, PAGE_SIZE, { signal: controller.signal }, cursor)
        .then((r) => {
          // Skip ids already shown, in case a page repeats a row.
          const shown = cursor ? tipsRef.current : [];
          const seen = new Set(shown.map((t) => t.id));
          const fresh = r.tips.filter((t) => !seen.has(t.id));
          const added = fresh.length;

          const next = [...shown, ...fresh];
          tipsRef.current = next;
          setTips(next);
          // The backend sends `nextCursor: null` on the last page.
          nextCursorRef.current = r.nextCursor ?? null;
          setHasMore(r.nextCursor != null);
          setError(null);
          setPageError(null);
          // Only announce for appended pages; the first page is already
          // conveyed by the page itself loading.
          if (cursor) {
            // The running total keeps consecutive announcements different, so
            // the live region changes and is read out every time.
            const total = next.length;
            setAnnouncement(
              added === 0
                ? "No more tips to load."
                : added === 1
                  ? `1 more tip loaded. ${total} tips shown.`
                  : `${added} more tips loaded. ${total} tips shown.`,
            );
          }
        })
        .catch((e: unknown) => {
          // Ignore aborted requests — component is unmounted or jwt changed.
          if (e instanceof ApiError && e.code === "ABORTED") return;
          const message = e instanceof Error ? e.message : "Something went wrong.";
          // A failed later page must not replace the rows already shown with
          // a page-level error — report it beside the button so it can retry.
          if (!cursor) setError(message);
          else setPageError("Couldn't load more tips. Try again.");
        })
        .finally(() => {
          if (abortControllerRef.current === controller) {
            abortControllerRef.current = null;
            setLoading(false);
            setLoadingMore(false);
          }
        });
    },
    [jwt],
  );

  useEffect(() => {
    tipsRef.current = [];
    nextCursorRef.current = null;
    setTips([]);
    setHasMore(true);
    setPageError(null);
    fetchPage(null);

    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [fetchPage]);

  const [hideError, setHideError] = useState<string | null>(null);

  function setHidden(id: string, hidden: boolean) {
    const next = tipsRef.current.map((t) => (t.id === id ? { ...t, messageHidden: hidden } : t));
    tipsRef.current = next;
    setTips(next);
  }

  // Shown straight away and put back if the backend refuses.
  async function toggleHidden(tip: Tip) {
    if (!jwt) return;
    const hidden = !tip.messageHidden;
    setHideError(null);
    setHidden(tip.id, hidden);
    try {
      await creatorApi.setMessageHidden(jwt, tip.id, hidden);
    } catch {
      setHidden(tip.id, !hidden);
      setHideError(`Couldn't ${hidden ? "hide" : "unhide"} the message. Try again.`);
    }
  }

  function loadMore() {
    if (loading || !nextCursorRef.current) return;
    fetchPage(nextCursorRef.current);
  }

  return (
    <div className="flex flex-col gap-6 animate-fade-in">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-fg">Tip History</h1>
        <p className="text-sm text-fg-subtle mt-1">All tips received, newest first</p>
      </div>

      {/*
        Appended rows land below the button, which keeps focus — so without a
        live region a screen reader user gets no signal that anything happened
        or how much arrived. Polite rather than assertive: it is a confirmation,
        not an interruption. Empty on the first page, which the page load
        already conveys.
      */}
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>

      {/* Error */}
      {error && <ErrorPanel message={error} onRetry={() => fetchPage(null)} retrying={loading} />}

      {hideError && (
        <p role="alert" className="text-sm text-danger">
          {hideError}
        </p>
      )}

      {/* Table */}
      <Card glass={false}>
        <div role="table" aria-label="Tip history" className="w-full">
          {/* Column headers */}
          <div role="rowgroup">
            <div
              role="row"
              className="sr-only sm:not-sr-only grid grid-cols-12 gap-4 pb-3 border-b border-hairline text-xs text-fg-faint uppercase tracking-wider"
            >
              <span role="columnheader" className="col-span-4">
                From
              </span>
              <span role="columnheader" className="col-span-2 text-right">
                Amount
              </span>
              <span role="columnheader" className="col-span-4">
                Message
              </span>
              <span role="columnheader" className="col-span-2 text-right">
                When
              </span>
            </div>
          </div>

          {/* Loading skeletons */}
          {loading && tips.length === 0 && (
            <div role="rowgroup" className="divide-y divide-hairline">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} role="row" className="grid grid-cols-12 gap-4 py-3 animate-pulse">
                  <div role="cell" className="col-span-4 h-4 rounded bg-hairline" />
                  <div role="cell" className="col-span-2 h-4 rounded bg-hairline" />
                  <div role="cell" className="col-span-4 h-4 rounded bg-hairline/50" />
                  <div role="cell" className="col-span-2 h-4 rounded bg-hairline" />
                </div>
              ))}
            </div>
          )}

          {/* Empty state */}
          {!loading && tips.length === 0 && !error && (
            <p role="status" className="text-sm text-fg-faint py-8 text-center">
              No tips received yet. Share your link to get started!
            </p>
          )}

          {/* Tip rows */}
          {tips.length > 0 && (
            <div role="rowgroup" className="divide-y divide-hairline">
              {tips.map((tip) => (
                <div
                  key={tip.id}
                  role="row"
                  className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-4 gap-y-1 py-3 hover:bg-surface-strong transition-colors rounded-lg sm:grid-cols-12 sm:gap-4"
                >
                  {/* Sender */}
                  <SenderCell address={tip.fromAddress} />

                  {/* Amount */}
                  <span
                    role="cell"
                    className="text-right text-sm font-semibold text-accent sm:col-span-2"
                  >
                    ${formatRawUsdc(tip.amount, 2)}
                  </span>

                  {/* Message */}
                  <MessageCell
                    message={tip.message}
                    hidden={!!tip.messageHidden}
                    onToggleHidden={() => void toggleHidden(tip)}
                  />

                  {/* Time */}
                  <span role="cell" className="text-right sm:col-span-2">
                    <TimeAgo iso={tip.ledgerAt} className="text-xs text-fg-faint">
                      {timeAgo(tip.ledgerAt)}
                    </TimeAgo>
                    <TxLink txHash={tip.txHash} />
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {hasMore && tips.length > 0 && (
          <div className="pt-4 flex flex-col items-center gap-2">
            {pageError && <p className="text-xs text-danger">{pageError}</p>}
            <Button variant="ghost" size="sm" loading={loadingMore} onClick={loadMore}>
              {pageError ? "Retry" : loadingMore ? "Loading more…" : "Load more"}
            </Button>
          </div>
        )}

        {!hasMore && tips.length > 0 && (
          <p className="pt-4 text-center text-xs text-fg-faint">That&rsquo;s all your tips.</p>
        )}
      </Card>
    </div>
  );
}
