/**
 * src/components/QRDownload.test.tsx
 *
 * Unit tests for QRDownload's copy affordances.
 *
 * The scenario that matters is a phone hitting the dev server over a LAN IP:
 * an insecure origin, where navigator.clipboard is simply not there.  jsdom
 * gives us that for free — it exposes neither navigator.clipboard nor
 * document.execCommand unless a test installs them.
 *
 * Covers:
 *   - A working clipboard confirms the copy
 *   - A blocked clipboard produces visible feedback rather than a silent no-op
 *   - The failure exposes the link for manual copying, pre-selected
 *   - The failure can be dismissed, and clears on a successful retry
 *   - The inline copy control reports success, failure, and recovery
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QRDownload } from "./QRDownload";

const SLUG = "ada";
const PNG_URL = "https://api.novatip.xyz/qr/ada.png";

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Give the page a working Clipboard API; returns the spy. */
function grantClipboard() {
  const writeText = vi.fn(async () => {});
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
    writable: true,
  });
  return writeText;
}

/** Strip every copy mechanism — what an insecure origin actually looks like. */
function blockClipboard() {
  Object.defineProperty(navigator, "clipboard", {
    value: undefined,
    configurable: true,
    writable: true,
  });
  Reflect.deleteProperty(document, "execCommand");
}

function expectedTipUrl() {
  return `${window.location.origin}/${SLUG}`;
}

const copyButton = () => screen.getByRole("button", { name: "Copy tip URL" });

beforeEach(() => {
  blockClipboard();
});

afterEach(() => {
  cleanup();
  blockClipboard();
  vi.restoreAllMocks();
});

// ── Accessible name ──────────────────────────────────────────────────────────

describe("QRDownload – QR graphic", () => {
  it("exposes an accessible name describing whose tip page it opens", () => {
    render(<QRDownload slug={SLUG} pngUrl={PNG_URL} />);

    expect(screen.getByRole("img", { name: `QR code for @${SLUG} tip page` })).toBeInTheDocument();
  });
});

// ── Successful copy ───────────────────────────────────────────────────────────

describe("QRDownload – successful copy", () => {
  it("writes the tip URL and confirms it", async () => {
    const writeText = grantClipboard();
    render(<QRDownload slug={SLUG} pngUrl={PNG_URL} />);

    await userEvent.click(copyButton());

    expect(writeText).toHaveBeenCalledWith(expectedTipUrl());
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Copy tip URL" })).toHaveTextContent("Copied!"),
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

// ── Failed copy ───────────────────────────────────────────────────────────────

describe("QRDownload – failed copy", () => {
  it("does not fail silently when the clipboard is unavailable", async () => {
    render(<QRDownload slug={SLUG} pngUrl={PNG_URL} />);

    await userEvent.click(copyButton());

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/couldn't copy automatically/i);
    expect(screen.getByRole("button", { name: "Copy tip URL" })).toHaveTextContent("Failed");
  });

  it("reports the failure when the Clipboard API rejects", async () => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: vi.fn(async () => {
          throw new Error("denied");
        }),
      },
      configurable: true,
      writable: true,
    });
    render(<QRDownload slug={SLUG} pngUrl={PNG_URL} />);

    await userEvent.click(copyButton());

    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  it("offers the link in a pre-selected field so it can be copied by hand", async () => {
    render(<QRDownload slug={SLUG} pngUrl={PNG_URL} />);

    await userEvent.click(copyButton());

    const field = await screen.findByLabelText(/tip link to copy manually/i);
    expect(field).toHaveValue(expectedTipUrl());
    expect(field).toHaveFocus();
    expect((field as HTMLInputElement).selectionStart).toBe(0);
    expect((field as HTMLInputElement).selectionEnd).toBe(expectedTipUrl().length);
  });

  it("keeps the failure on screen instead of hiding it after a moment", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(<QRDownload slug={SLUG} pngUrl={PNG_URL} />);

      await userEvent.click(copyButton());
      await screen.findByRole("alert");

      vi.advanceTimersByTime(10_000);

      expect(screen.getByRole("alert")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

// ── Recovering ────────────────────────────────────────────────────────────────

describe("QRDownload – recovering from a failure", () => {
  it("dismisses the fallback on request", async () => {
    render(<QRDownload slug={SLUG} pngUrl={PNG_URL} />);

    await userEvent.click(copyButton());
    await screen.findByRole("alert");

    await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));

    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Copy tip URL" })).toHaveTextContent("Copy");
  });

  it("clears the fallback once a copy finally works", async () => {
    render(<QRDownload slug={SLUG} pngUrl={PNG_URL} />);

    await userEvent.click(copyButton());
    await screen.findByRole("alert");

    grantClipboard();
    await userEvent.click(copyButton());

    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Copy tip URL" })).toHaveTextContent("Copied!");
  });
});

describe("QRDownload – printed link", () => {
  it("lets the URL wrap in print and keeps it truncated on screen", () => {
    render(<QRDownload slug={SLUG} pngUrl={PNG_URL} />);

    expect(screen.getByText(expectedTipUrl())).toHaveClass(
      "truncate",
      "print:whitespace-normal",
      "print:break-all",
      "print:overflow-visible",
    );
  });
});

describe("QRDownload – print", () => {
  it("opens the print dialog and stays off the printout", async () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    render(<QRDownload slug={SLUG} pngUrl={PNG_URL} />);

    const button = screen.getByRole("button", { name: "Print QR code" });
    expect(button).toHaveClass("no-print");

    await userEvent.click(button);
    expect(print).toHaveBeenCalledTimes(1);
  });
});

describe("QRDownload – share", () => {
  function defineShare(value: unknown) {
    Object.defineProperty(navigator, "share", { value, configurable: true, writable: true });
  }

  afterEach(() => {
    defineShare(undefined);
  });

  it("hides Share when the browser has no share sheet", () => {
    defineShare(undefined);
    render(<QRDownload slug={SLUG} pngUrl={PNG_URL} />);

    expect(screen.queryByRole("button", { name: "Share tip page" })).not.toBeInTheDocument();
  });

  it("shows Share and opens the sheet when the browser supports it", async () => {
    const share = vi.fn(async () => {});
    defineShare(share);
    render(<QRDownload slug={SLUG} pngUrl={PNG_URL} />);

    await userEvent.click(await screen.findByRole("button", { name: "Share tip page" }));

    expect(share).toHaveBeenCalledWith({ title: `Tip @${SLUG} on Novatip`, url: expectedTipUrl() });
  });

  it("shows no error when the sheet is cancelled", async () => {
    const share = vi.fn(async () => {
      throw new DOMException("cancelled", "AbortError");
    });
    defineShare(share);
    render(<QRDownload slug={SLUG} pngUrl={PNG_URL} />);

    await userEvent.click(await screen.findByRole("button", { name: "Share tip page" }));

    expect(share).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy tip URL" })).toHaveTextContent("Copy");
  });
});
