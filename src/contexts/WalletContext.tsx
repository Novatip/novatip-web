"use client";

/**
 * contexts/WalletContext.tsx
 *
 * Global wallet state for novatip-web.
 *
 * Provides:
 *   - publicKey          connected Stellar address (or null)
 *   - jwt                session JWT issued by novatip-backend (or null)
 *   - isConnected        boolean convenience flag
 *   - isRestoring        true until localStorage rehydration finishes on mount
 *   - isConnecting       true while the connect flow is in progress
 *   - connect()          trigger Freighter connection + SIWS auth
 *   - disconnect()       clear local session
 */

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { connectFreighter, isFreighterInstalled, signNonce } from "@/lib/wallet";
import { authApi } from "@/lib/api";
import { onUnauthorized } from "@/lib/authEvents";
import { isJwtExpired } from "@/lib/jwt";

// ── Types ─────────────────────────────────────────────────────────────────────

/** Narrows `error` so the UI can special-case recovery, e.g. a link to install Freighter. */
export type WalletErrorCode = "FREIGHTER_NOT_INSTALLED";

interface WalletState {
  publicKey: string | null;
  jwt: string | null;
  isConnected: boolean;
  isRestoring: boolean;
  isConnecting: boolean;
  isSigningIn: boolean;
  error: string | null;
  errorCode: WalletErrorCode | null;
  connect: () => Promise<void>;
  retrySignIn: () => Promise<void>;
  disconnect: () => void;
}

// ── Context ───────────────────────────────────────────────────────────────────

const WalletContext = createContext<WalletState | null>(null);

const JWT_STORAGE_KEY = "novatip_jwt";
const PK_STORAGE_KEY = "novatip_pk";

function storageGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // The in-memory wallet state still works when storage is unavailable.
  }
}

function storageRemove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // The in-memory wallet state is cleared below.
  }
}

// ── Provider ──────────────────────────────────────────────────────────────────

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [jwt, setJwt] = useState<string | null>(null);
  const [isRestoring, setIsRestoring] = useState(true);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<WalletErrorCode | null>(null);

  // Monotonically incremented whenever a sign-in starts, the user disconnects,
  // or the active account changes. Any in-flight sign-in whose captured ID no
  // longer matches is stale and must not write its token to storage or state.
  const sessionIdRef = useRef(0);

  // Rehydrate from localStorage on mount. The two are restored independently:
  // a connected wallet with no creator session is the normal state for someone
  // who only came to tip, and requiring both would log them straight back out.
  useEffect(() => {
    const storedPk = storageGet(PK_STORAGE_KEY);
    if (storedPk) setPublicKey(storedPk);

    const storedJwt = storageGet(JWT_STORAGE_KEY);
    if (storedJwt) {
      // Skip the guaranteed-failing round trip for a token that's already
      // expired. The server still gets the final say on every other case.
      if (isJwtExpired(storedJwt)) {
        storageRemove(JWT_STORAGE_KEY);
      } else {
        setJwt(storedJwt);
      }
    }

    setIsRestoring(false);

    return () => {
      sessionIdRef.current += 1;
    };
  }, []);

  // A 401 from any API call means the session is no longer valid (expired or
  // otherwise rejected by the server, which remains the authority). Drop back
  // to disconnected everywhere at once instead of leaving each dashboard
  // widget to fail on its own with an inline error.
  useEffect(() => {
    return onUnauthorized(() => {
      sessionIdRef.current += 1;
      storageRemove(JWT_STORAGE_KEY);
      storageRemove(PK_STORAGE_KEY);
      setPublicKey(null);
      setJwt(null);
      setIsSigningIn(false);
      setError("Your session has expired. Please reconnect your wallet.");
      setErrorCode(null);
    });
  }, []);

  // Follow connects and disconnects made in other tabs. The `storage` event
  // only fires in documents other than the one that wrote, so this never
  // echoes this tab's own changes back at it. Only the two session keys matter;
  // key === null means localStorage was cleared wholesale, which is a
  // disconnect for both of them.
  useEffect(() => {
    function handleStorage(event: StorageEvent) {
      const cleared = event.key === null;
      if (!cleared && event.key !== PK_STORAGE_KEY && event.key !== JWT_STORAGE_KEY) return;

      if (cleared || event.key === PK_STORAGE_KEY) {
        sessionIdRef.current += 1;
        setPublicKey(cleared ? null : event.newValue);
        setIsSigningIn(false);
      }
      if (cleared || event.key === JWT_STORAGE_KEY) {
        // Same rule as rehydration: an already-expired token is not a session.
        const token = cleared ? null : event.newValue;
        setJwt(token && !isJwtExpired(token) ? token : null);
      }

      // A message about this tab's own attempt is stale once another tab has
      // changed who is connected.
      setError(null);
      setErrorCode(null);
    }

    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  /**
   * Exchange a wallet signature for a creator session (SIWS).
   *
   * Only the creator dashboard needs this. Sending a tip does not: the tip is
   * an on-chain transaction the wallet signs directly, and the backend is never
   * in that path. Returns null instead of throwing so a sign-in failure cannot
   * take the wallet connection down with it — the connected `error` state is
   * still set so the failure (rejected, wallet locked, nonce expired) is visible.
   */
  const signIn = useCallback(async (pk: string): Promise<string | null> => {
    const attemptId = ++sessionIdRef.current;
    setIsSigningIn(true);
    setError(null);
    try {
      const { nonce } = await authApi.challenge(pk);
      if (sessionIdRef.current !== attemptId) return null;

      const signatureHex = await signNonce(nonce, pk);
      if (sessionIdRef.current !== attemptId) return null;

      const { jwt: token } = await authApi.verify(pk, signatureHex);
      if (sessionIdRef.current !== attemptId) return null;

      storageSet(JWT_STORAGE_KEY, token);
      setJwt(token);
      setError(null);
      return token;
    } catch (err) {
      if (sessionIdRef.current !== attemptId) return null;
      const message = err instanceof Error ? err.message : "Sign-in failed. Please try again.";
      setError(message);
      return null;
    } finally {
      if (sessionIdRef.current === attemptId) {
        setIsSigningIn(false);
      }
    }
  }, []);

  const retrySignIn = useCallback(async () => {
    if (!publicKey || isSigningIn) return;
    await signIn(publicKey);
  }, [publicKey, isSigningIn, signIn]);

  const connect = useCallback(async () => {
    setIsConnecting(true);
    setError(null);
    setErrorCode(null);

    try {
      if (!(await isFreighterInstalled())) {
        setErrorCode("FREIGHTER_NOT_INSTALLED");
        throw new Error(
          "Freighter wallet extension not found. Install it from freighter.app, then reload this page.",
        );
      }

      // Connecting means one thing: we know which account the user is. That is
      // everything the tip flow requires, so it is committed immediately and
      // nothing after this point can un-connect the wallet.
      const pk = await connectFreighter();
      sessionIdRef.current += 1;
      storageSet(PK_STORAGE_KEY, pk);
      setPublicKey(pk);

      // Best-effort creator session for the dashboard. Never blocks a tip.
      void signIn(pk);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Wallet connection failed.";
      setError(message);
    } finally {
      setIsConnecting(false);
    }
  }, [signIn]);

  const disconnect = useCallback(() => {
    sessionIdRef.current += 1;
    storageRemove(JWT_STORAGE_KEY);
    storageRemove(PK_STORAGE_KEY);
    setPublicKey(null);
    setJwt(null);
    setIsSigningIn(false);
    setError(null);
    setErrorCode(null);
  }, []);

  return (
    <WalletContext.Provider
      value={{
        publicKey,
        jwt,
        isConnected: !!publicKey,
        isRestoring,
        isConnecting,
        isSigningIn,
        error,
        errorCode,
        connect,
        retrySignIn,
        disconnect,
      }}
    >
      {children}
    </WalletContext.Provider>
  );
}

// ── Hook ──────────────────────────────────────────────────────────────────────

export function useWallet(): WalletState {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error("useWallet must be used inside <WalletProvider>");
  return ctx;
}
