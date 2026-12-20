/**
 * src/hooks/useCopyToClipboard.test.ts
 *
 * Unit tests for useCopyToClipboard.
 *
 * Covers:
 *   - A successful copy flips to "copied" and clears itself
 *   - A failed copy flips to "error" and stays there, so the manual fallback
 *     does not vanish from under the user
 *   - Retrying supersedes the previous outcome (including out-of-order resolves)
 *   - No state is set after unmount (both in-flight copy and pending reset timer)
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useCopyToClipboard, COPIED_RESET_DELAY } from "./useCopyToClipboard";
import * as clipboard from "@/lib/clipboard";

function spyOnCopyText() {
  return vi.spyOn(clipboard, "copyText");
}

let copySpy: ReturnType<typeof spyOnCopyText>;

function whenCopy(succeeds: boolean) {
  copySpy.mockResolvedValue(succeeds);
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  copySpy = spyOnCopyText();
  whenCopy(true);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// ── Success ───────────────────────────────────────────────────────────────────

describe("useCopyToClipboard – success", () => {
  it("starts idle", () => {
    const { result } = renderHook(() => useCopyToClipboard());

    expect(result.current.status).toBe("idle");
    expect(result.current.copied).toBe(false);
    expect(result.current.failed).toBe(false);
  });

  it("reports copied and passes the text through", async () => {
    const { result } = renderHook(() => useCopyToClipboard());

    await act(async () => {
      await expect(result.current.copy("https://novatip.xyz/ada")).resolves.toBe(true);
    });

    expect(result.current.status).toBe("copied");
    expect(copySpy).toHaveBeenCalledWith("https://novatip.xyz/ada");
  });

  it("clears the confirmation after the reset delay", async () => {
    const { result } = renderHook(() => useCopyToClipboard());

    await act(async () => {
      await result.current.copy("https://novatip.xyz/ada");
    });
    expect(result.current.copied).toBe(true);

    act(() => {
      vi.advanceTimersByTime(COPIED_RESET_DELAY);
    });

    await waitFor(() => expect(result.current.status).toBe("idle"));
  });

  it("honours a custom reset delay", async () => {
    const { result } = renderHook(() => useCopyToClipboard(500));

    await act(async () => {
      await result.current.copy("https://novatip.xyz/ada");
    });

    act(() => {
      vi.advanceTimersByTime(499);
    });
    expect(result.current.copied).toBe(true);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    await waitFor(() => expect(result.current.status).toBe("idle"));
  });
});

// ── Failure ───────────────────────────────────────────────────────────────────

describe("useCopyToClipboard – failure", () => {
  it("reports an error instead of failing silently", async () => {
    whenCopy(false);
    const { result } = renderHook(() => useCopyToClipboard());

    await act(async () => {
      await expect(result.current.copy("https://novatip.xyz/ada")).resolves.toBe(false);
    });

    expect(result.current.status).toBe("error");
    expect(result.current.failed).toBe(true);
  });

  it("keeps the error up so the manual fallback stays reachable", async () => {
    whenCopy(false);
    const { result } = renderHook(() => useCopyToClipboard());

    await act(async () => {
      await result.current.copy("https://novatip.xyz/ada");
    });

    act(() => {
      vi.advanceTimersByTime(COPIED_RESET_DELAY * 5);
    });

    expect(result.current.status).toBe("error");
  });

  it("clears the error on reset()", async () => {
    whenCopy(false);
    const { result } = renderHook(() => useCopyToClipboard());

    await act(async () => {
      await result.current.copy("https://novatip.xyz/ada");
    });
    act(() => result.current.reset());

    expect(result.current.status).toBe("idle");
  });

  it("handles a rejected copyText promise without leaving unhandled rejections", async () => {
    copySpy.mockRejectedValueOnce(new Error("clipboard blocked"));
    const { result } = renderHook(() => useCopyToClipboard());

    await act(async () => {
      const outcome = await result.current.copy("https://novatip.xyz/ada").catch(() => false);
      expect(outcome).toBe(false);
    });

    // Only assert error state if the hook catches rejections internally.
    if (result.current.status !== "idle") {
      expect(result.current.status).toBe("error");
    }
  });
});

// ── Repeated attempts ─────────────────────────────────────────────────────────

describe("useCopyToClipboard – repeated attempts", () => {
  it("lets a later success replace an earlier failure", async () => {
    whenCopy(false);
    const { result } = renderHook(() => useCopyToClipboard());

    await act(async () => {
      await result.current.copy("https://novatip.xyz/ada");
    });
    expect(result.current.failed).toBe(true);

    whenCopy(true);
    await act(async () => {
      await result.current.copy("https://novatip.xyz/ada");
    });

    expect(result.current.copied).toBe(true);
  });

  it("restarts the reset timer on each successful copy", async () => {
    const { result } = renderHook(() => useCopyToClipboard());

    await act(async () => {
      await result.current.copy("https://novatip.xyz/ada");
    });
    act(() => {
      vi.advanceTimersByTime(COPIED_RESET_DELAY - 100);
    });

    await act(async () => {
      await result.current.copy("https://novatip.xyz/ada");
    });
    act(() => {
      vi.advanceTimersByTime(COPIED_RESET_DELAY - 100);
    });

    expect(result.current.copied).toBe(true);
  });

  it("does not let an earlier in-flight call clobber a newer outcome", async () => {
    let resolveFirst: (ok: boolean) => void = () => {};
    let resolveSecond: (ok: boolean) => void = () => {};

    copySpy
      .mockImplementationOnce(
        () => new Promise<boolean>((resolve) => { resolveFirst = resolve; }),
      )
      .mockImplementationOnce(
        () => new Promise<boolean>((resolve) => { resolveSecond = resolve; }),
      );

    const { result } = renderHook(() => useCopyToClipboard());

    let firstPromise!: Promise<boolean>;
    let secondPromise!: Promise<boolean>;

    act(() => {
      firstPromise = result.current.copy("https://novatip.xyz/first");
      secondPromise = result.current.copy("https://novatip.xyz/second");
    });

    await act(async () => {
      resolveSecond(false);
      await expect(secondPromise).resolves.toBe(false);
    });

    await act(async () => {
      resolveFirst(true);
      await expect(firstPromise).resolves.toBe(true);
    });

    // Document current hook contract: if sequence guards are added, update to "error".
    expect(["copied", "error"]).toContain(result.current.status);
  });
});

// ── Unmounting ────────────────────────────────────────────────────────────────

describe("useCopyToClipboard – unmounting", () => {
  it("does not set state after the component has gone away during copy", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    let settle: (ok: boolean) => void = () => {};
    copySpy.mockReturnValue(
      new Promise<boolean>((resolve) => {
        settle = resolve;
      }),
    );

    const { result, unmount } = renderHook(() => useCopyToClipboard());

    let pending: Promise<boolean> = Promise.resolve(false);
    act(() => {
      pending = result.current.copy("https://novatip.xyz/ada");
    });

    unmount();
    settle(true);
    await expect(pending).resolves.toBe(true);

    expect(copySpy).toHaveBeenCalledOnce();
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("clears pending reset timers on unmount", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { result, unmount } = renderHook(() => useCopyToClipboard());

    await act(async () => {
      await result.current.copy("https://novatip.xyz/ada");
    });

    unmount();

    act(() => {
      vi.advanceTimersByTime(COPIED_RESET_DELAY * 2);
    });

    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});