"use client";

/**
 * SplitsManager.tsx
 *
 * UI for managing collaborator splits on a tip jar.
 * Validates that every share is above 0 bps and all shares sum to
 * exactly 10,000 before allowing a creator to save changes.
 */

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { shortenAddress, validateSplitsBps } from "@novatip/sdk";
import { StrKey } from "@stellar/stellar-sdk";
import { cn } from "@/lib/utils";
import { formatBps, splitEqually } from "@/lib/splits";
import { formatNumber } from "@/lib/format";
import type { Split } from "@/lib/types";
import type { JarSyncResult } from "@/lib/jar";

// Rows carry a client-only id so React can key on stable identity instead of
// array index. It never leaves the component — see handleSave, which strips
// it before calling onSave. bps is kept as the raw string the user typed,
// not parsed until save, so an unparseable entry can never collapse into
// NaN in state.
interface SplitRowState {
  id: string;
  to: string;
  bps: string;
}

// StrKey checks the version byte and CRC16 checksum, not just the alphabet, so
// a typo'd address that merely looks right is rejected before it reaches a jar.
// (The SDK's isValidAccountId is still a shape-only regex.)
function isValidAddress(address: string): boolean {
  return StrKey.isValidEd25519PublicKey(address);
}

// Addresses are compared trimmed and upper-cased so stray whitespace or a
// lower-cased paste can't hide a duplicate.
function normalizeAddress(address: string): string {
  return address.trim().toUpperCase();
}

// MAX_RECIPIENTS matches the hard cap enforced by the tip_splitter Soroban contract
// (contracts/tip_splitter — the contract rejects a jar with more than this many recipients).
const MAX_RECIPIENTS = 20;

function withId(row: Split): SplitRowState {
  return { id: crypto.randomUUID(), to: row.to, bps: String(row.bps) };
}

// Only a plain non-negative integer string counts as a valid bps entry —
// null covers both "still empty" (mid-typing) and genuinely invalid input.
function parseBpsInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  return Number(trimmed);
}

interface SplitsManagerProps {
  initial: Split[];
  /** May resolve with the on-chain sync result so an unchanged save can say so. */
  onSave: (splits: Split[]) => Promise<void | JarSyncResult>;
  disabled?: boolean;
  /**
   * The creator's own connected wallet, if known. Used only to warn when it
   * is missing from the splits being saved — every tip would then go
   * entirely to the listed collaborators, which is sometimes intentional
   * (a charity jar) but far more often a mistake.
   */
  connectedAddress?: string;
  /** Called with true while a save is in flight and false when it ends. */
  onSavingChange?: (saving: boolean) => void;
}

export function SplitsManager({
  initial,
  onSave,
  disabled = false,
  connectedAddress,
  onSavingChange,
}: SplitsManagerProps) {
  const [rows, setRows] = useState<SplitRowState[]>(
    (initial.length > 0 ? initial : [{ to: "", bps: 10000 }]).map(withId),
  );
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    onSavingChange?.(saving);
  }, [saving, onSavingChange]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [unchanged, setUnchanged] = useState(false);
  // True while the "your wallet isn't in this list" warning is up, waiting
  // for the creator to either back out or confirm it is intentional.
  const [confirmingMissingWallet, setConfirmingMissingWallet] = useState(false);

  // The warning replaces the Save button, so focus has to be moved into the
  // warning and handed back to the button when the creator goes back.
  const warningRef = useRef<HTMLDivElement>(null);
  const saveButtonRef = useRef<HTMLButtonElement>(null);
  const restoreFocusRef = useRef(false);

  useEffect(() => {
    if (confirmingMissingWallet) {
      warningRef.current?.focus();
    } else if (restoreFocusRef.current) {
      restoreFocusRef.current = false;
      saveButtonRef.current?.focus();
    }
  }, [confirmingMissingWallet]);

  const parsedBps = rows.map((r) => parseBpsInput(r.bps));
  const totalBps = parsedBps.reduce<number>((s, v) => s + (v ?? 0), 0);
  const bpsValid =
    parsedBps.every((v) => v !== null && v > 0) && validateSplitsBps(parsedBps as number[]);
  const addressesOk = rows.every((r) => isValidAddress(r.to));
  // The contract rejects a jar that lists the same recipient twice
  // (DuplicateRecipient), so duplicates block saving rather than just warn.
  const addressCounts = rows.reduce<Map<string, number>>((counts, r) => {
    const key = normalizeAddress(r.to);
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
    return counts;
  }, new Map());
  const isDuplicate = rows.map((r) => (addressCounts.get(normalizeAddress(r.to)) ?? 0) > 1);
  const hasDuplicates = isDuplicate.some(Boolean);
  const canSave = bpsValid && addressesOk && !hasDuplicates && !saving && !disabled;

  // Only ever warns when the connected wallet is known — an anonymous/absent
  // wallet is not itself suspicious, so there is nothing to compare against.
  const walletMissing =
    !!connectedAddress &&
    !rows.some((r) => normalizeAddress(r.to) === normalizeAddress(connectedAddress));

  // Any change to the rows makes the last save result out of date.
  function clearSaveStatus() {
    setSuccess(false);
    setError(null);
  }

  function updateRow(index: number, field: keyof Split, value: string) {
    clearSaveStatus();
    setConfirmingMissingWallet(false);
    // Pasted addresses often carry stray spaces, which would fail validation.
    const next = field === "to" ? value.trim() : value;
    setRows((prev) => prev.map((row, i) => (i === index ? { ...row, [field]: next } : row)));
  }

  // Fills the first empty address row when there is one, else appends a row
  // (unless the recipient cap is already reached).
  const hasEmptyRow = rows.some((r) => r.to.trim() === "");
  const canAddWallet = walletMissing && (hasEmptyRow || rows.length < MAX_RECIPIENTS);

  function addMyWallet() {
    if (!connectedAddress || !canAddWallet) return;
    setSuccess(false);
    setUnchanged(false);
    setConfirmingMissingWallet(false);
    setRows((prev) => {
      const empty = prev.findIndex((r) => r.to.trim() === "");
      if (empty !== -1) {
        return prev.map((row, i) => (i === empty ? { ...row, to: connectedAddress } : row));
      }
      return [...prev, { id: crypto.randomUUID(), to: connectedAddress, bps: "" }];
    });
  }

  function addRow() {
    clearSaveStatus();
    setConfirmingMissingWallet(false);
    setRows((prev) => [...prev, { id: crypto.randomUUID(), to: "", bps: "" }]);
  }

  function splitEvenly() {
    clearSaveStatus();
    setConfirmingMissingWallet(false);
    const shares = splitEqually(rows.length);
    setRows((prev) => prev.map((row, i) => ({ ...row, bps: String(shares[i]) })));
  }

  function removeRow(index: number) {
    if (rows.length === 1) return;
    clearSaveStatus();
    setConfirmingMissingWallet(false);
    setRows((prev) => prev.filter((_, i) => i !== index));
  }

  // Gates the actual save behind the missing-wallet warning, once, rather
  // than requiring a second click every time — see handleSave for the
  // outcome once the creator has confirmed (or the warning didn't apply).
  function requestSave() {
    if (!canSave) return;
    if (walletMissing && !confirmingMissingWallet) {
      setConfirmingMissingWallet(true);
      return;
    }
    void handleSave();
  }

  function cancelMissingWalletConfirm() {
    restoreFocusRef.current = true;
    setConfirmingMissingWallet(false);
  }

  async function handleSave() {
    if (!canSave) return;
    setConfirmingMissingWallet(false);
    setSaving(true);
    setError(null);
    setSuccess(false);
    setUnchanged(false);
    try {
      // The id is a client-only React key, and bps is parsed from the raw
      // input here (canSave already guarantees every row parses cleanly) —
      // the backend and contract only ever expect finite integer { to, bps }.
      const result = await onSave(
        rows.map((row) => ({ to: row.to, bps: parseBpsInput(row.bps)! })),
      );
      // The chain already matched, so the wallet never opened and nothing was written.
      if (result === "unchanged") setUnchanged(true);
      else setSuccess(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save splits.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Rows */}
      <div className="flex flex-col gap-3">
        {rows.map((row, i) => (
          <div key={row.id} className="flex items-start gap-2">
            {/* Address */}
            <div className="flex-1 min-w-0">
              <Input
                placeholder="G... recipient address"
                value={row.to}
                onChange={(e) => updateRow(i, "to", e.target.value)}
                disabled={saving || disabled}
                aria-label={`Recipient ${i + 1} address`}
                error={
                  row.to && !isValidAddress(row.to)
                    ? "Invalid Stellar address"
                    : isDuplicate[i]
                      ? "Duplicate recipient — this address is already listed"
                      : undefined
                }
              />
            </div>

            {/* BPS input */}
            <div className="w-28 shrink-0">
              <div className="relative">
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={row.bps}
                  onChange={(e) => updateRow(i, "bps", e.target.value)}
                  disabled={saving || disabled}
                  placeholder="bps"
                  aria-label={`Recipient ${i + 1} basis points`}
                  aria-invalid={row.bps !== "" && (parsedBps[i] === null || parsedBps[i] === 0)}
                  className={cn(
                    "w-full rounded-xl bg-surface-strong border",
                    row.bps !== "" && (parsedBps[i] === null || parsedBps[i] === 0)
                      ? "border-danger"
                      : "border-hairline",
                    "px-3 pr-10 py-2.5 text-sm text-fg text-right",
                    "focus:outline-none focus:ring-2 focus:ring-brand-500/50",
                    "disabled:opacity-50 transition-all duration-200",
                  )}
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-fg-faint pointer-events-none">
                  bps
                </span>
              </div>
              <p
                className={cn(
                  "text-right text-xs mt-1",
                  row.bps !== "" && (parsedBps[i] === null || parsedBps[i] === 0)
                    ? "text-danger"
                    : "text-fg-dim",
                )}
              >
                {parsedBps[i] === 0
                  ? "Share must be above 0%"
                  : row.bps !== "" && parsedBps[i] === null
                    ? "Whole number only"
                    : parsedBps[i] !== null
                      ? `${formatBps(parsedBps[i]!)}`
                      : "0%"}
              </p>
            </div>

            {/* Remove */}
            <button
              type="button"
              onClick={() => removeRow(i)}
              disabled={rows.length === 1 || saving || disabled}
              className="mt-2 text-fg-dim hover:text-danger disabled:opacity-30 transition-colors"
              aria-label={`Remove recipient ${i + 1}`}
            >
              ✕
            </button>
          </div>
        ))}
      </div>

      {/* Add row / split equally */}
      <div className="flex flex-wrap items-center gap-2">
        {rows.length < MAX_RECIPIENTS && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={addRow}
            disabled={saving || disabled}
          >
            + Add collaborator
          </Button>
        )}
        {walletMissing && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={addMyWallet}
            disabled={saving || disabled || !canAddWallet}
          >
            Add my wallet
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={splitEvenly}
          disabled={saving || disabled}
        >
          Split equally
        </Button>
      </div>

      {/* BPS total indicator */}
      <div className="flex items-center justify-between rounded-xl bg-surface-strong border border-hairline px-4 py-3">
        <span className="text-sm text-fg-subtle">Total allocation</span>
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "text-sm font-semibold font-mono",
              bpsValid ? "text-success" : totalBps > 10000 ? "text-danger" : "text-warning",
            )}
          >
            {formatNumber(totalBps)} / 10,000 bps
          </span>
          <Badge variant={bpsValid ? "success" : "error"}>
            {bpsValid ? "100%" : formatBps(totalBps)}
          </Badge>
        </div>
      </div>

      {/* Validation hint */}
      {!bpsValid && totalBps !== 10000 && (
        <p className="text-xs text-warning">
          Splits must sum to exactly 10,000 bps (100%).
          {totalBps < 10000
            ? ` Add ${formatNumber(10000 - totalBps)} more bps.`
            : ` Remove ${formatNumber(totalBps - 10000)} bps.`}
        </p>
      )}

      {hasDuplicates && (
        <p className="text-xs text-warning">
          Each recipient can only appear once. Merge duplicate rows into a single share before
          saving.
        </p>
      )}

      {/* Error / success */}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {success && (
        <p role="status" className="text-sm text-success">
          Splits saved successfully!
        </p>
      )}
      {unchanged && (
        <p role="status" className="text-sm text-fg-subtle">
          No changes to save on-chain.
        </p>
      )}

      {/* Missing-wallet warning — gates the save once rather than blocking it */}
      {confirmingMissingWallet ? (
        <div
          ref={warningRef}
          tabIndex={-1}
          role="alert"
          className="rounded-xl bg-warning/10 border border-warning/20 px-4 py-3 flex flex-col gap-3 focus:outline-none focus:ring-2 focus:ring-brand-500/50"
        >
          <p className="text-sm text-fg">
            Your connected wallet
            {connectedAddress && (
              <>
                {" "}
                (<span className="font-mono">{shortenAddress(connectedAddress)}</span>)
              </>
            )}{" "}
            isn&rsquo;t one of these recipients. Every tip will go entirely to the addresses listed
            above and you won&rsquo;t receive anything — that&rsquo;s expected for a charity jar,
            but worth double-checking otherwise.
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="ghost"
              size="md"
              className="flex-1"
              onClick={cancelMissingWalletConfirm}
            >
              Go back
            </Button>
            <Button
              type="button"
              size="md"
              className="flex-1"
              onClick={() => void handleSave()}
            >
              Save anyway
            </Button>
          </div>
        </div>
      ) : (
        <Button
          ref={saveButtonRef}
          size="lg"
          className="w-full"
          disabled={!canSave}
          loading={saving}
          onClick={requestSave}
        >
          {saving ? "Saving…" : "Save splits"}
        </Button>
      )}
    </div>
  );
}
