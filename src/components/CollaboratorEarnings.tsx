"use client";

/**
 * CollaboratorEarnings.tsx
 *
 * Displays earnings breakdown for each collaborator in a split.
 * Fetches on mount from the /analytics/collaborators endpoint.
 */

import { useCallback, useEffect } from "react";
import { analyticsApi } from "@/lib/api";
import { useAbortableRequest } from "@/hooks/useAbortableRequest";
import { shortenAddress } from "@novatip/sdk";
import { formatRawUsdc } from "@/lib/rawAmount";
import { Card, CardHeader, CardTitle } from "@/components/ui/Card";
import { CopyAddressButton } from "@/components/CopyAddressButton";
import { ErrorPanel } from "@/components/ui/ErrorPanel";
import { cn } from "@/lib/utils";

interface Collaborator {
  to: string;
  bps: number;
  sharePercent: number;
  totalEarnedRaw: string;
}

interface CollaboratorEarningsProps {
  jwt: string;
}

export function CollaboratorEarnings({ jwt }: CollaboratorEarningsProps) {
  const { data: collaborators, loading, error, run } = useAbortableRequest<Collaborator[]>([]);

  const fetchCollaborators = useCallback(() => {
    run((signal) => analyticsApi.collaborators(jwt, { signal }).then((r) => r.collaborators));
  }, [jwt, run]);

  // Initial fetch
  useEffect(() => {
    fetchCollaborators();
  }, [fetchCollaborators]);

  return (
    <Card>
      <CardHeader>
        <CardTitle level={2}>Collaborator Earnings</CardTitle>
      </CardHeader>

      {loading && (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="flex items-center gap-3 animate-pulse">
              <div className="h-8 w-8 rounded-full bg-hairline" />
              <div className="flex-1 h-4 rounded bg-hairline" />
              <div className="h-4 w-16 rounded bg-hairline" />
            </div>
          ))}
        </div>
      )}

      {/* Non-blocking error notice — shown above the list so stale data remains visible */}
      {error && (
        <div className="mb-3">
          <ErrorPanel message={error} onRetry={fetchCollaborators} retrying={loading} />
        </div>
      )}

      {!loading && !error && collaborators.length === 0 && (
        <p className="text-sm text-fg-faint py-4 text-center">
          No collaborators yet — add splits to share tips with others!
        </p>
      )}

      {!loading && collaborators.length > 0 && (
        <ul className="space-y-2" aria-label="Collaborator earnings">
          {collaborators.map((c) => (
            <CollaboratorRow key={c.to} collaborator={c} />
          ))}
        </ul>
      )}
    </Card>
  );
}

// ── Row ───────────────────────────────────────────────────────────────────────

function CollaboratorRow({ collaborator }: { collaborator: Collaborator }) {
  return (
    <li
      className={cn(
        "flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors",
        "hover:bg-surface-strong",
      )}
    >
      {/* Address + copy control */}
      <span className="flex-1 min-w-0 flex items-center gap-1.5">
        <span className="font-mono text-sm text-fg-muted truncate">
          {shortenAddress(collaborator.to)}
        </span>
        <CopyAddressButton address={collaborator.to} />
      </span>

      {/* Amount */}
      <span className="text-sm font-semibold text-accent shrink-0">
        ${formatRawUsdc(collaborator.totalEarnedRaw, 2)}
      </span>
    </li>
  );
}
