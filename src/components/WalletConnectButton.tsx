"use client";

/**
 * WalletConnectButton.tsx
 *
 * Shows connect / disconnect state and triggers the Freighter SIWS flow.
 * Used in the Header and optionally on the tip page when a wallet is required.
 */

import { useWallet, type WalletErrorCode } from "@/contexts/WalletContext";
import { useEffect } from "react";
import { COPIED_RESET_DELAY, useCopyToClipboard } from "@/hooks/useCopyToClipboard";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { shortenAddress } from "@novatip/sdk";

interface WalletConnectButtonProps {
  size?: "sm" | "md" | "lg";
  className?: string;
  /** Hide the retry button and error, for screens that already show their own. */
  hideSignIn?: boolean;
}

const FREIGHTER_INSTALL_URL = "https://freighter.app";
const FREIGHTER_NOT_INSTALLED_PREFIX =
  "Freighter wallet extension not found. Install it from ";
const FREIGHTER_NOT_INSTALLED_SUFFIX = ", then reload this page.";

function DisconnectIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 5H5v14h4M14 8l4 4-4 4M9 12h9" />
    </svg>
  );
}

// The connected-account chip in the header. A creator setting up splits or
// pointing a collaborator at their account has no other way to get the full
// address out of the shortened display, so the chip itself copies it.
function AddressChip({ publicKey }: { publicKey: string }) {
  const { copied, failed, copy, reset } = useCopyToClipboard();

  // A failed copy has no manual fallback here, so go back to idle by itself.
  useEffect(() => {
    if (!failed) return;
    const timer = setTimeout(reset, COPIED_RESET_DELAY);
    return () => clearTimeout(timer);
  }, [failed, reset]);

  const label = copied
    ? "Full address copied"
    : failed
      ? "Couldn't copy address — try again"
      : `Copy full wallet address ${publicKey}`;

  return (
    <button
      type="button"
      onClick={() => void copy(publicKey)}
      title={copied ? "Copied to clipboard" : `Click to copy: ${publicKey}`}
      className={cn(
        "flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2 py-1.5 font-mono text-xs transition-colors sm:px-3",
        "focus:outline-none focus:ring-2 focus:ring-brand-500/50",
        failed
          ? "border-danger/20 bg-danger/10 text-danger hover:bg-danger/15"
          : "border-success/20 bg-success/10 text-success hover:bg-success/15",
      )}
      aria-label={label}
      aria-live="polite"
    >
      <span
        className={cn(
          "h-1.5 w-1.5 shrink-0 rounded-full",
          failed ? "bg-danger" : "animate-pulse-slow bg-success",
        )}
        aria-hidden="true"
      />
      <span>
        {copied ? "Copied!" : failed ? "Copy failed" : shortenAddress(publicKey)}
      </span>
    </button>
  );
}

function ConnectionError({
  error,
  errorCode,
  prefix = "",
}: {
  error: string;
  errorCode: WalletErrorCode | null;
  prefix?: string;
}) {
  if (errorCode === "FREIGHTER_NOT_INSTALLED") {
    return (
      <p
        role="alert"
        aria-live="polite"
        className="max-w-xs text-right text-xs text-danger"
      >
        {FREIGHTER_NOT_INSTALLED_PREFIX}
        <a
          href={FREIGHTER_INSTALL_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2 hover:text-danger/80 focus:outline-none focus:ring-2 focus:ring-brand-500/50"
        >
          freighter.app
        </a>
        {FREIGHTER_NOT_INSTALLED_SUFFIX}
      </p>
    );
  }

  return (
    <p
      role="alert"
      aria-live="polite"
      className="max-w-xs text-right text-xs text-danger"
    >
      {prefix}
      {error}
    </p>
  );
}

export function WalletConnectButton({
  size = "md",
  className,
  hideSignIn = false,
}: WalletConnectButtonProps) {
  const {
    publicKey,
    isConnected,
    isConnecting,
    isSigningIn,
    error,
    errorCode,
    connect,
    retrySignIn,
    disconnect,
  } = useWallet();

  if (isConnected && publicKey) {
    return (
      <div className="flex flex-col items-end gap-1">
        <div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
          <AddressChip publicKey={publicKey} />
          {!hideSignIn && (error || isSigningIn) && (
            <Button
              variant="secondary"
              size="sm"
              loading={isSigningIn}
              disabled={isSigningIn}
              onClick={() => void retrySignIn()}
              aria-label="Retry sign-in"
              aria-busy={isSigningIn}
            >
              {isSigningIn ? "Signing in…" : "Retry sign-in"}
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            className={className}
            onClick={() => void disconnect()}
            aria-label="Disconnect wallet"
            title="Disconnect wallet"
          >
            <DisconnectIcon className="h-4 w-4 sm:hidden" />
            <span className="hidden sm:inline">Disconnect</span>
          </Button>
        </div>
        {!hideSignIn && error && (
          <ConnectionError
            error={error}
            errorCode={errorCode}
            prefix="Sign-in failed: "
          />
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        variant="primary"
        size={size}
        loading={isConnecting}
        disabled={isConnecting}
        className={className}
        onClick={() => void connect()}
        aria-busy={isConnecting}
      >
        {isConnecting ? "Connecting…" : "Connect Wallet"}
      </Button>
      {error && <ConnectionError error={error} errorCode={errorCode} />}
    </div>
  );
}