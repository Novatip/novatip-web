"use client";

/**
 * components/JarStatusBanner.tsx
 *
 * Shows whether the creator's jar is actually registered on the tip_splitter
 * contract. A backend creator row can exist with no jar behind it — claimed
 * before on-chain registration existed, or a wallet signature was rejected
 * during onboarding — and the first tip to one fails with JarNotFound. The
 * creator has no way to see that before a supporter hits it, so this checks
 * proactively and explains how to fix it.
 *
 * A failed check (RPC down, network blip) is swallowed rather than shown as
 * either state: the rest of the dashboard does not depend on this, and a
 * spurious "not registered" from a flaky check would be worse than saying
 * nothing until the next check succeeds.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { readJar } from "@/lib/jar";
import { config } from "@/lib/config";
import { getContractExplorerUrl } from "@/lib/explorer";
import type { Jar } from "@novatip/sdk";

type JarStatus = "checking" | "registered" | "missing" | "unknown";

interface JarStatusBannerProps {
  jarId: string;
  /** The splits saved in the backend. When given, they are compared with the chain. */
  splits?: readonly { to: string; bps: number }[];
}

/** Same addresses with the same shares, whatever order they are listed in. */
function sameSplits(
  a: readonly { to: string; bps: number }[],
  b: readonly { to: string; bps: number }[],
): boolean {
  if (a.length !== b.length) return false;
  const key = (s: { to: string; bps: number }) => `${s.to}:${s.bps}`;
  const left = a.map(key).sort();
  const right = b.map(key).sort();
  return left.every((k, i) => k === right[i]);
}

export function JarStatusBanner({ jarId, splits }: JarStatusBannerProps) {
  const [status, setStatus] = useState<JarStatus>("checking");
  const [jar, setJar] = useState<Jar | null>(null);

  useEffect(() => {
    let cancelled = false;
    setStatus("checking");

    readJar(jarId)
      .then((found) => {
        if (cancelled) return;
        setJar(found);
        setStatus(found ? "registered" : "missing");
      })
      .catch(() => {
        if (!cancelled) setStatus("unknown");
      });

    return () => {
      cancelled = true;
    };
  }, [jarId]);

  if (status === "checking" || status === "unknown") return null;

  if (status === "registered" && jar && splits && !sameSplits(jar.splits, splits)) {
    return (
      <div
        role="alert"
        className="rounded-xl bg-warning/10 border border-warning/20 px-4 py-3 flex flex-col gap-2"
      >
        <p className="text-sm font-semibold text-warning">
          Your on-chain splits differ from the saved ones
        </p>
        <p className="text-sm text-fg-subtle">
          Tips are paid by the splits on the contract, which are not the ones shown in your
          dashboard. Open Splits and save once to bring them back in line.
        </p>
        <Link
          href="/dashboard/splits"
          className="self-start text-sm font-medium text-accent hover:text-accent-strong"
        >
          Go to Splits &rarr;
        </Link>
      </div>
    );
  }

  if (status === "registered") {
    const contractUrl = getContractExplorerUrl(config.stellar.tipSplitterContractId);
    return (
      <p className="flex items-center gap-1.5 text-xs text-fg-faint">
        <span className="h-1.5 w-1.5 rounded-full bg-success shrink-0" aria-hidden="true" />
        Jar registered on-chain
        {contractUrl && (
          <a
            href={contractUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent hover:text-accent-strong"
          >
            View contract
          </a>
        )}
      </p>
    );
  }

  return (
    <div
      role="alert"
      className="rounded-xl bg-danger/10 border border-danger/20 px-4 py-3 flex flex-col gap-2"
    >
      <p className="text-sm font-semibold text-danger">
        Your jar isn&rsquo;t registered on-chain yet
      </p>
      <p className="text-sm text-fg-subtle">
        Tips to your link will fail until this is fixed. Open Splits and save once — even the
        default 100%-to-you split registers it, no changes required.
      </p>
      <Link
        href="/dashboard/splits"
        className="self-start text-sm font-medium text-accent hover:text-accent-strong"
      >
        Go to Splits →
      </Link>
    </div>
  );
}
