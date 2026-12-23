/**
 * src/contexts/WalletContext.test.tsx
 *
 * Behavioural tests for the two ways a session enters or leaves the app
 * without the user clicking anything new:
 *
 *   - rehydration on mount, where the wallet key and the creator JWT are
 *     restored independently from storage
 *   - teardown on a 401 broadcast, which must clear the key, the JWT and
 *     storage together and explain why
 *   - following a connect or disconnect made in another tab, which arrives as
 *     a `storage` event and must only react to the two session keys
 *
 * Both paths are load-bearing: a bug in rehydration silently logs a returning
 * visitor out, and a bug in teardown leaves the dashboard rendering against a
 * dead token. They are pinned here through `useWallet`, the same interface
 * every screen consumes, rather than by reaching into the provider's state.
 *
 * The storage keys are asserted by name on purpose. They are the contract
 * between this provider and a previous visit to the site — an existing
 * session lives under these exact keys — so renaming one is a breaking change
 * that should fail a test, not slip through because the test imported the
 * same private constant.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, act, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { WalletProvider, useWallet } from "./WalletContext";
import { emitUnauthorized } from "@/lib/authEvents";
import { connectFreighter, isFreighterInstalled, signNonce } from "@/lib/wallet";
import { authApi } from "@/lib/api";

// The provider imports the Freighter helpers even though neither rehydration
// nor teardown calls them. Replacing the module keeps this file focused on
// state transitions instead of a wallet extension that is not installed in
// the test environment.
vi.mock("@/lib/wallet", () => ({
  connectFreighter: vi.fn(),
  isFreighterInstalled: vi.fn(),
  signNonce: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  authApi: {
    challenge: vi.fn(),
    verify: vi.fn(),
  },
}));

// ── Fixtures ──────────────────────────────────────────────────────────────────

const PK_KEY = "novatip_pk";
const JWT_KEY = "novatip_jwt";

const PUBLIC_KEY = "GABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890ABCDEFGHIJKLMNOPQR";

const EXPIRY_MESSAGE = "Your session has expired. Please reconnect your wallet.";

/** Encode a JWT payload the way `lib/jwt.ts` decodes it: base64url, unpadded. */
function base64Url(obj: unknown): string {
  return btoa(JSON.stringify(obj)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function makeJwt(expOffsetSeconds: number): string {
  const header = base64Url({ alg: "none", typ: "JWT" });
  const payload = base64Url({
    exp: Math.floor(Date.now() / 1000) + expOffsetSeconds,
  });
  return `${header}.${payload}.signature`;
}

const VALID_JWT = makeJwt(3600);
const EXPIRED_JWT = makeJwt(-3600);

/**
 * Renders the public surface of the context. Reading through the hook means
 * these tests fail if the provider stops exposing a field, which is exactly
 * as important as the field's value.
 */
function WalletProbe() {
  const { publicKey, jwt, isConnected, isRestoring, isSigningIn, error, connect, disconnect } =
    useWallet();

  return (
    <>
      <output data-testid="public-key">{publicKey ?? "none"}</output>
      <output data-testid="jwt">{jwt ?? "none"}</output>
      <output data-testid="is-connected">{String(isConnected)}</output>
      <output data-testid="is-restoring">{String(isRestoring)}</output>
      <output data-testid="is-signing-in">{String(isSigningIn)}</output>
      <output data-testid="error">{error ?? "none"}</output>
      <button type="button" onClick={() => void connect()}>
        Connect wallet
      </button>
      <button type="button" onClick={disconnect}>
        Disconnect wallet
      </button>
    </>
  );
}

function renderWallet() {
  return render(
    <WalletProvider>
      <WalletProbe />
    </WalletProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  localStorage.clear();
});

// ── Rehydration (#239) ────────────────────────────────────────────────────────

describe("WalletProvider – rehydration", () => {
  it("restores a stored public key without requiring a creator session", () => {
    // The normal state for someone who only came to tip: the wallet is
    // connected, but there is no dashboard session and never was. Requiring
    // a JWT here would log them straight back out.
    localStorage.setItem(PK_KEY, PUBLIC_KEY);

    renderWallet();

    expect(screen.getByTestId("public-key")).toHaveTextContent(PUBLIC_KEY);
    expect(screen.getByTestId("is-connected")).toHaveTextContent("true");
    expect(screen.getByTestId("jwt")).toHaveTextContent("none");
    expect(screen.getByTestId("error")).toHaveTextContent("none");
    expect(localStorage.getItem(JWT_KEY)).toBeNull();
  });

  it("restores a stored JWT that has not expired", () => {
    localStorage.setItem(PK_KEY, PUBLIC_KEY);
    localStorage.setItem(JWT_KEY, VALID_JWT);

    renderWallet();

    expect(screen.getByTestId("jwt")).toHaveTextContent(VALID_JWT);
    expect(screen.getByTestId("is-connected")).toHaveTextContent("true");
    // The token is still valid, so it must survive rehydration in storage too.
    expect(localStorage.getItem(JWT_KEY)).toBe(VALID_JWT);
  });

  it("removes an expired JWT instead of restoring it", () => {
    localStorage.setItem(PK_KEY, PUBLIC_KEY);
    localStorage.setItem(JWT_KEY, EXPIRED_JWT);

    renderWallet();

    expect(screen.getByTestId("jwt")).toHaveTextContent("none");
    // Expiry only discards the dead token — it must not take the wallet
    // connection down with it.
    expect(screen.getByTestId("public-key")).toHaveTextContent(PUBLIC_KEY);
    expect(screen.getByTestId("is-connected")).toHaveTextContent("true");
    // Skipping the round trip is only useful if the dead token is also gone;
    // leaving it behind would make every later visit repeat the same check.
    expect(localStorage.getItem(JWT_KEY)).toBeNull();
  });
});

// ── Session teardown on 401 (#240) ────────────────────────────────────────────

describe("WalletProvider – session teardown on 401", () => {
  it("clears the key, the JWT and storage when a 401 is broadcast", () => {
    localStorage.setItem(PK_KEY, PUBLIC_KEY);
    localStorage.setItem(JWT_KEY, VALID_JWT);

    renderWallet();

    // Confirm the session was actually live before tearing it down, so this
    // test cannot pass against a provider that never restored anything.
    expect(screen.getByTestId("is-connected")).toHaveTextContent("true");
    expect(screen.getByTestId("jwt")).toHaveTextContent(VALID_JWT);

    act(() => {
      emitUnauthorized();
    });

    expect(screen.getByTestId("public-key")).toHaveTextContent("none");
    expect(screen.getByTestId("jwt")).toHaveTextContent("none");
    expect(screen.getByTestId("is-connected")).toHaveTextContent("false");
    expect(localStorage.getItem(PK_KEY)).toBeNull();
    expect(localStorage.getItem(JWT_KEY)).toBeNull();
  });

  it("sets the session-expired message when a 401 is broadcast", () => {
    localStorage.setItem(PK_KEY, PUBLIC_KEY);
    localStorage.setItem(JWT_KEY, VALID_JWT);

    renderWallet();

    act(() => {
      emitUnauthorized();
    });

    expect(screen.getByTestId("error")).toHaveTextContent(EXPIRY_MESSAGE);
  });

  it("clears the same state when the user disconnects deliberately", async () => {
    localStorage.setItem(PK_KEY, PUBLIC_KEY);
    localStorage.setItem(JWT_KEY, VALID_JWT);

    const user = userEvent.setup();
    renderWallet();

    expect(screen.getByTestId("is-connected")).toHaveTextContent("true");

    await user.click(screen.getByRole("button", { name: "Disconnect wallet" }));

    expect(screen.getByTestId("public-key")).toHaveTextContent("none");
    expect(screen.getByTestId("jwt")).toHaveTextContent("none");
    expect(screen.getByTestId("is-connected")).toHaveTextContent("false");
    expect(localStorage.getItem(PK_KEY)).toBeNull();
    expect(localStorage.getItem(JWT_KEY)).toBeNull();

    // A deliberate disconnect is not an expiry. Leaving the 401 message
    // behind would tell someone who just disconnected that their session
    // expired, which is both wrong and confusing.
    expect(screen.getByTestId("error")).toHaveTextContent("none");
  });
});

// ── Cross-tab sync ────────────────────────────────────────────────────────────

/**
 * What the browser dispatches in *other* tabs when a tab writes localStorage.
 * jsdom does not fire it for same-document writes, so these tests dispatch it
 * by hand, the way ThemeToggle's tests do.
 */
function storageEvent(key: string | null, newValue: string | null) {
  act(() => {
    window.dispatchEvent(new StorageEvent("storage", { key, newValue }));
  });
}

describe("WalletProvider – cross-tab sync", () => {
  it("connects when another tab stores a public key", () => {
    renderWallet();
    expect(screen.getByTestId("is-connected")).toHaveTextContent("false");

    storageEvent(PK_KEY, PUBLIC_KEY);

    expect(screen.getByTestId("public-key")).toHaveTextContent(PUBLIC_KEY);
    expect(screen.getByTestId("is-connected")).toHaveTextContent("true");
  });

  it("adopts a session when another tab stores a JWT", () => {
    renderWallet();

    storageEvent(JWT_KEY, VALID_JWT);

    expect(screen.getByTestId("jwt")).toHaveTextContent(VALID_JWT);
  });

  it("does not adopt a JWT that has already expired", () => {
    renderWallet();

    storageEvent(JWT_KEY, EXPIRED_JWT);

    expect(screen.getByTestId("jwt")).toHaveTextContent("none");
  });

  it("disconnects when another tab removes the public key", () => {
    localStorage.setItem(PK_KEY, PUBLIC_KEY);
    renderWallet();
    expect(screen.getByTestId("is-connected")).toHaveTextContent("true");

    storageEvent(PK_KEY, null);

    expect(screen.getByTestId("public-key")).toHaveTextContent("none");
    expect(screen.getByTestId("is-connected")).toHaveTextContent("false");
  });

  it("drops the session when another tab removes the JWT, keeping the wallet", () => {
    localStorage.setItem(PK_KEY, PUBLIC_KEY);
    localStorage.setItem(JWT_KEY, VALID_JWT);
    renderWallet();

    storageEvent(JWT_KEY, null);

    expect(screen.getByTestId("jwt")).toHaveTextContent("none");
    expect(screen.getByTestId("is-connected")).toHaveTextContent("true");
  });

  it("disconnects fully when another tab clears all of localStorage", () => {
    localStorage.setItem(PK_KEY, PUBLIC_KEY);
    localStorage.setItem(JWT_KEY, VALID_JWT);
    renderWallet();

    storageEvent(null, null);

    expect(screen.getByTestId("public-key")).toHaveTextContent("none");
    expect(screen.getByTestId("jwt")).toHaveTextContent("none");
  });

  it("clears a stale error when another tab changes who is connected", () => {
    localStorage.setItem(PK_KEY, PUBLIC_KEY);
    localStorage.setItem(JWT_KEY, VALID_JWT);
    renderWallet();
    act(() => {
      emitUnauthorized();
    });
    expect(screen.getByTestId("error")).toHaveTextContent(EXPIRY_MESSAGE);

    storageEvent(PK_KEY, PUBLIC_KEY);

    expect(screen.getByTestId("error")).toHaveTextContent("none");
  });

  it("ignores storage events for unrelated keys", () => {
    localStorage.setItem(PK_KEY, PUBLIC_KEY);
    localStorage.setItem(JWT_KEY, VALID_JWT);
    renderWallet();
    act(() => {
      emitUnauthorized();
    });

    storageEvent("novatip_theme", "dark");
    storageEvent("something_else", null);

    // Untouched: still disconnected by the 401, error message still showing.
    expect(screen.getByTestId("is-connected")).toHaveTextContent("false");
    expect(screen.getByTestId("error")).toHaveTextContent(EXPIRY_MESSAGE);
  });

  it("leaves a live session alone for unrelated keys", () => {
    localStorage.setItem(PK_KEY, PUBLIC_KEY);
    localStorage.setItem(JWT_KEY, VALID_JWT);
    renderWallet();

    storageEvent("novatip_theme", "dark");
    storageEvent("something_else", null);

    expect(screen.getByTestId("public-key")).toHaveTextContent(PUBLIC_KEY);
    expect(screen.getByTestId("jwt")).toHaveTextContent(VALID_JWT);
  });

  it("stops listening once the provider unmounts", () => {
    const remove = vi.spyOn(window, "removeEventListener");
    const { unmount } = renderWallet();

    unmount();

    expect(remove).toHaveBeenCalledWith("storage", expect.any(Function));
  });
});

// ── Rehydration flag (#711) ───────────────────────────────────────────────────

describe("WalletProvider – restoration state", () => {
  it("never renders as finished-restoring and disconnected when a session is stored", () => {
    localStorage.setItem(PK_KEY, PUBLIC_KEY);
    localStorage.setItem(JWT_KEY, VALID_JWT);

    const renders: Array<{ isRestoring: boolean; isConnected: boolean }> = [];
    function Observer() {
      const { isRestoring, isConnected } = useWallet();
      renders.push({ isRestoring, isConnected });
      return null;
    }

    render(
      <WalletProvider>
        <Observer />
      </WalletProvider>,
    );

    expect(renders.length).toBeGreaterThan(0);
    // On every render, either restoration is still in progress or the stored
    // wallet is already connected — never the false-disconnected state that
    // flashes the connect prompt.
    for (const snap of renders) {
      expect(snap.isRestoring || snap.isConnected).toBe(true);
    }
    expect(renders[renders.length - 1]).toEqual({ isRestoring: false, isConnected: true });
  });

  it("finishes restoring as disconnected for a new visitor", () => {
    renderWallet();

    expect(screen.getByTestId("is-restoring")).toHaveTextContent("false");
    expect(screen.getByTestId("is-connected")).toHaveTextContent("false");
  });
});

// ── Stale sign-in cancellation (#712) ─────────────────────────────────────────

describe("WalletProvider – sign-in cancellation", () => {
  it("stores the JWT on a normal sign-in", async () => {
    vi.mocked(isFreighterInstalled).mockResolvedValue(true);
    vi.mocked(connectFreighter).mockResolvedValue(PUBLIC_KEY);
    vi.mocked(authApi.challenge).mockResolvedValue({ nonce: "test-nonce" });
    vi.mocked(signNonce).mockResolvedValue("deadbeef");
    vi.mocked(authApi.verify).mockResolvedValue({ jwt: VALID_JWT });

    const user = userEvent.setup();
    renderWallet();

    await user.click(screen.getByRole("button", { name: "Connect wallet" }));

    await waitFor(() => {
      expect(screen.getByTestId("jwt")).toHaveTextContent(VALID_JWT);
    });
    expect(localStorage.getItem(JWT_KEY)).toBe(VALID_JWT);
    expect(screen.getByTestId("is-signing-in")).toHaveTextContent("false");
  });

  it("ignores a late verify response after the user disconnects", async () => {
    let resolveVerify!: (value: { jwt: string }) => void;
    const verifyPromise = new Promise<{ jwt: string }>((resolve) => {
      resolveVerify = resolve;
    });

    vi.mocked(isFreighterInstalled).mockResolvedValue(true);
    vi.mocked(connectFreighter).mockResolvedValue(PUBLIC_KEY);
    vi.mocked(authApi.challenge).mockResolvedValue({ nonce: "test-nonce" });
    vi.mocked(signNonce).mockResolvedValue("deadbeef");
    vi.mocked(authApi.verify).mockReturnValue(verifyPromise);

    const user = userEvent.setup();
    renderWallet();

    await user.click(screen.getByRole("button", { name: "Connect wallet" }));

    await waitFor(() => {
      expect(authApi.verify).toHaveBeenCalledWith(PUBLIC_KEY, "deadbeef");
    });

    await user.click(screen.getByRole("button", { name: "Disconnect wallet" }));
    expect(screen.getByTestId("is-connected")).toHaveTextContent("false");
    expect(screen.getByTestId("is-signing-in")).toHaveTextContent("false");

    await act(async () => {
      resolveVerify({ jwt: VALID_JWT });
      await verifyPromise;
    });

    expect(screen.getByTestId("jwt")).toHaveTextContent("none");
    expect(screen.getByTestId("is-connected")).toHaveTextContent("false");
    expect(localStorage.getItem(JWT_KEY)).toBeNull();
    expect(localStorage.getItem(PK_KEY)).toBeNull();
  });

  it("ignores a late verify response after another tab switches the account", async () => {
    const OTHER_KEY = "GOTHERACCOUNT1234567890ABCDEFGHIJKLMNOPQRSTUVWXYZ123456";
    let resolveVerify!: (value: { jwt: string }) => void;
    const verifyPromise = new Promise<{ jwt: string }>((resolve) => {
      resolveVerify = resolve;
    });

    vi.mocked(isFreighterInstalled).mockResolvedValue(true);
    vi.mocked(connectFreighter).mockResolvedValue(PUBLIC_KEY);
    vi.mocked(authApi.challenge).mockResolvedValue({ nonce: "test-nonce" });
    vi.mocked(signNonce).mockResolvedValue("deadbeef");
    vi.mocked(authApi.verify).mockReturnValue(verifyPromise);

    const user = userEvent.setup();
    renderWallet();

    await user.click(screen.getByRole("button", { name: "Connect wallet" }));

    await waitFor(() => {
      expect(authApi.verify).toHaveBeenCalledWith(PUBLIC_KEY, "deadbeef");
    });

    storageEvent(PK_KEY, OTHER_KEY);
    expect(screen.getByTestId("public-key")).toHaveTextContent(OTHER_KEY);

    await act(async () => {
      resolveVerify({ jwt: VALID_JWT });
      await verifyPromise;
    });

    expect(screen.getByTestId("jwt")).toHaveTextContent("none");
    expect(localStorage.getItem(JWT_KEY)).toBeNull();
  });
});
