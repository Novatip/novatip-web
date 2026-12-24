/**
 * src/app/dashboard/history/page.test.tsx
 *
 * Accessibility tests for the history page's "Load more" control, plus the
 * pagination rules themselves.
 *
 * Covers:
 *   - The number of newly appended rows is announced politely (aria-live)
 *   - The in-flight state is conveyed on the button, not just as a spinner
 *   - Focus is not stolen from the button when a page lands
 *   - A second page is appended without duplicating a row repeated across
 *     the offset boundary
 *   - The "all tips shown" cap message appears once the total reaches
 *     RECENT_TIPS_MAX_LIMIT
 *   - hasMore (and the Load more button) goes away once a page shorter than
 *     the page size comes back
 *   - A long message can be read in full: title carries the full text and the
 *     cell expands on click and on Enter
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import HistoryPage from "./page";

// ── Mocks ─────────────────────────────────────────────────────────────────────

const recent = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api", () => ({
  analyticsApi: { recent },
  RECENT_TIPS_MAX_LIMIT: 100,
}));

vi.mock("@/contexts/WalletContext", () => ({
  useWallet: () => ({ jwt: "jwt" }),
}));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

// ── Fixtures ──────────────────────────────────────────────────────────────────

const PAGE_SIZE = 20;

function makeTips(count: number, startId = 0) {
  return Array.from({ length: count }, (_, i) => ({
    id: `tip-${startId + i}`,
    fromAddress: "GABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890ABCDEFGHIJKLMNOPQR",
    amount: "50000000",
    message: "great work",
    ledgerAt: "2024-01-01T00:00:00Z",
  }));
}

/** First page is full (so "Load more" shows); the second page is short. */
function twoPages(secondPageSize: number) {
  recent
    .mockResolvedValueOnce({ tips: makeTips(PAGE_SIZE, 0), nextCursor: "c1" })
    .mockResolvedValueOnce({
      tips: makeTips(secondPageSize, PAGE_SIZE),
      nextCursor: secondPageSize === PAGE_SIZE ? "c2" : null,
    });
}

// ── Announcement ──────────────────────────────────────────────────────────────

describe("HistoryPage – load more announcement", () => {
  it("politely announces the number of newly added rows", async () => {
    twoPages(3);
    const user = userEvent.setup();

    render(<HistoryPage />);

    const button = await screen.findByRole("button", { name: "Load more" });
    await user.click(button);

    const status = await screen.findByRole("status");
    await waitFor(() => expect(status).toHaveTextContent("3 more tips loaded. 23 tips shown."));
    expect(status).toHaveAttribute("aria-live", "polite");
  });

  it("uses the singular form when exactly one row is added", async () => {
    twoPages(1);
    const user = userEvent.setup();

    render(<HistoryPage />);

    const button = await screen.findByRole("button", { name: "Load more" });
    await user.click(button);

    const status = await screen.findByRole("status");
    await waitFor(() => expect(status).toHaveTextContent("1 more tip loaded. 21 tips shown."));
  });

  it("announces every full page differently so the live region changes each time", async () => {
    recent
      .mockResolvedValueOnce({ tips: makeTips(PAGE_SIZE, 0), nextCursor: "c1" })
      .mockResolvedValueOnce({ tips: makeTips(PAGE_SIZE, PAGE_SIZE), nextCursor: "c2" })
      .mockResolvedValueOnce({ tips: makeTips(PAGE_SIZE, PAGE_SIZE * 2), nextCursor: "c3" });
    const user = userEvent.setup();

    render(<HistoryPage />);

    await user.click(await screen.findByRole("button", { name: "Load more" }));
    const status = await screen.findByRole("status");
    await waitFor(() =>
      expect(status).toHaveTextContent("20 more tips loaded. 40 tips shown."),
    );

    await user.click(await screen.findByRole("button", { name: "Load more" }));
    await waitFor(() =>
      expect(status).toHaveTextContent("20 more tips loaded. 60 tips shown."),
    );
  });

  it("does not announce zero tips when the only page was exactly full", async () => {
    recent
      .mockResolvedValueOnce({ tips: makeTips(PAGE_SIZE, 0), nextCursor: "c1" })
      .mockResolvedValueOnce({ tips: [], nextCursor: null });
    const user = userEvent.setup();

    render(<HistoryPage />);

    await user.click(await screen.findByRole("button", { name: "Load more" }));

    const status = await screen.findByRole("status");
    await waitFor(() => expect(status).toHaveTextContent("No more tips to load."));
    expect(status).not.toHaveTextContent(/\b0 more tips/);
    expect(screen.getByText(/that.s all your tips/i)).toBeInTheDocument();
  });

  it("does not announce anything for the initial page load", async () => {
    twoPages(3);

    render(<HistoryPage />);

    await screen.findByRole("button", { name: "Load more" });
    expect(screen.getByRole("status")).toHaveTextContent("");
  });
});

// ── In-flight state ───────────────────────────────────────────────────────────

describe("HistoryPage – in-flight state", () => {
  it("conveys the in-flight state on the button while the request is pending", async () => {
    let resolveSecond: (value: {
      tips: ReturnType<typeof makeTips>;
      nextCursor: string | null;
    }) => void;
    recent.mockResolvedValueOnce({ tips: makeTips(PAGE_SIZE, 0), nextCursor: "c1" }).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSecond = resolve;
        }),
    );

    const user = userEvent.setup();
    render(<HistoryPage />);

    const button = await screen.findByRole("button", { name: "Load more" });
    await user.click(button);

    // The label changes and aria-busy is set, so the state is conveyed to AT
    // rather than only shown as a spinner.
    const busy = await screen.findByRole("button", { name: "Loading more…" });
    expect(busy).toHaveAttribute("aria-busy", "true");

    // A full second page, so there is still more to fetch and the button
    // legitimately remains. A short page sets hasMore false and replaces it
    // with the "that's all" message, which is a different behaviour.
    resolveSecond!({ tips: makeTips(PAGE_SIZE, PAGE_SIZE), nextCursor: "c2" });

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Load more" })).not.toHaveAttribute("aria-busy"),
    );
  });
});

// ── Focus ─────────────────────────────────────────────────────────────────────

describe("HistoryPage – focus", () => {
  it("keeps focus on the button after a page lands", async () => {
    // Full second page so the button is still mounted and can hold focus.
    twoPages(PAGE_SIZE);
    const user = userEvent.setup();

    render(<HistoryPage />);

    const button = await screen.findByRole("button", { name: "Load more" });
    await user.click(button);

    await screen.findByRole("status");
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(`${PAGE_SIZE} more tips loaded. ${PAGE_SIZE * 2} tips shown.`),
    );

    expect(button).toHaveFocus();
  });
});

// ── Pagination rules ──────────────────────────────────────────────────────────

describe("HistoryPage – pagination", () => {
  it("appends a second page without duplicating a row repeated across the page boundary", async () => {
    // The component skips ids it already shows, in case a page repeats a
    // row. tip-19 (the last id of page one) is repeated here.
    recent
      .mockResolvedValueOnce({ tips: makeTips(PAGE_SIZE, 0), nextCursor: "c1" }) // tip-0..tip-19
      .mockResolvedValueOnce({ tips: makeTips(5, PAGE_SIZE - 1), nextCursor: null }); // tip-19..tip-23
    const user = userEvent.setup();

    render(<HistoryPage />);

    const button = await screen.findByRole("button", { name: "Load more" });
    // +1 for the column-header row, which also carries role="row".
    expect(screen.getAllByRole("row")).toHaveLength(PAGE_SIZE + 1);

    await user.click(button);

    await waitFor(() => {
      // 20 from page one + 4 genuinely new from page two — tip-19 is
      // filtered out as already shown, not appended a second time.
      expect(screen.getAllByRole("row")).toHaveLength(PAGE_SIZE + 4 + 1);
    });
    // The cursor from the first page is handed back for the second.
    expect(recent).toHaveBeenNthCalledWith(2, "jwt", PAGE_SIZE, expect.anything(), "c1");
  });

  it("shows the cap message once the loaded total reaches RECENT_TIPS_MAX_LIMIT", async () => {
    recent.mockResolvedValueOnce({ tips: makeTips(100, 0) });

    render(<HistoryPage />);

    await waitFor(() => expect(screen.getByText("Showing all tips (100 max)")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
  });

  it("drops hasMore (and the Load more button) once a page shorter than the page size comes back", async () => {
    recent.mockResolvedValueOnce({ tips: makeTips(7, 0) }); // fewer than PAGE_SIZE

    render(<HistoryPage />);

    await waitFor(() => expect(screen.getByText(/that.s all your tips/i)).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
  });
});

describe("HistoryPage – long messages", () => {
  const LONG = "This is a very long thank-you message. ".repeat(12).trim();

  function renderLong() {
    recent.mockResolvedValueOnce({
      tips: [{ ...makeTips(1, 0)[0], message: LONG }],
    });
    render(<HistoryPage />);
  }

  it("exposes the full text as a title", async () => {
    renderLong();
    const cell = await screen.findByTitle(LONG);
    expect(cell).toHaveTextContent(LONG);
    expect(cell).toHaveAttribute("aria-expanded", "false");
    expect(cell.className).toContain("truncate");
  });

  it("expands on click and collapses again", async () => {
    const user = userEvent.setup();
    renderLong();
    const cell = await screen.findByTitle(LONG);

    await user.click(cell);
    expect(cell).toHaveAttribute("aria-expanded", "true");
    expect(cell.className).not.toContain("truncate");

    await user.click(cell);
    expect(cell).toHaveAttribute("aria-expanded", "false");
  });

  it("expands from the keyboard with Enter", async () => {
    const user = userEvent.setup();
    renderLong();
    const cell = await screen.findByTitle(LONG);

    await user.tab();
    // Focus may land on the cell directly; tab until it does.
    while (document.activeElement !== cell) await user.tab();
    await user.keyboard("{Enter}");
    expect(cell).toHaveAttribute("aria-expanded", "true");
  });
});
