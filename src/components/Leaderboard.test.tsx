/**
 * src/components/Leaderboard.test.tsx
 *
 * Unit tests for Leaderboard's copy-address control.
 *
 * The fetch/abort/refetch machinery here is the same useAbortableRequest hook
 * covered directly in hooks/useAbortableRequest.test.ts, and the clipboard
 * fallback chain itself is covered in lib/clipboard.test.ts and
 * hooks/useCopyToClipboard.test.ts — this file only exercises what is unique
 * to Leaderboard: that each row wires a supporter's *full* address into that
 * existing hook, behind a control with an accessible name that confirms the
 * outcome.
 *
 * Covers:
 *   - Each supporter row renders a copy control with the full address in its
 *     accessible name
 *   - Clicking it copies the full (not shortened) address via useCopyToClipboard
 *   - A successful copy is confirmed through the control's accessible name
 *   - A failed copy is confirmed (differently) through the accessible name too
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Leaderboard } from "./Leaderboard";
import * as clipboard from "@/lib/clipboard";

const topSupporters = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  analyticsApi: { topSupporters },
}));

const ADDRESS = "GABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890ABCDEFGHIJKLMNOPQR";

function withOneSupporter() {
  return {
    supporters: [{ fromAddress: ADDRESS, tipCount: 3, totalAmountRaw: "50000000" }],
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Leaderboard – copy address control", () => {
  it("copies the supporter's full address and confirms success in the accessible name", async () => {
    topSupporters.mockResolvedValue(withOneSupporter());
    vi.spyOn(clipboard, "copyText").mockResolvedValue(true);
    const user = userEvent.setup();

    render(<Leaderboard jwt="jwt" />);

    const button = await screen.findByRole("button", {
      name: `Copy full address ${ADDRESS}`,
    });
    await user.click(button);

    expect(clipboard.copyText).toHaveBeenCalledWith(ADDRESS);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Full address copied" })).toBeInTheDocument(),
    );
  });

  it("confirms a failed copy through the accessible name instead of failing silently", async () => {
    topSupporters.mockResolvedValue(withOneSupporter());
    vi.spyOn(clipboard, "copyText").mockResolvedValue(false);
    const user = userEvent.setup();

    render(<Leaderboard jwt="jwt" />);

    const button = await screen.findByRole("button", {
      name: `Copy full address ${ADDRESS}`,
    });
    await user.click(button);

    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Couldn't copy address — try again" }),
      ).toBeInTheDocument(),
    );
  });
});

describe("Leaderboard – failed request", () => {
  it("shows only the error, not the empty state", async () => {
    topSupporters.mockRejectedValue(new Error("Network down"));
    render(<Leaderboard jwt="jwt" />);

    expect(await screen.findByText("Network down")).toBeInTheDocument();
    expect(screen.queryByText(/no supporters yet/i)).not.toBeInTheDocument();
  });
});

describe("Leaderboard – rank text", () => {
  const supporters = [
    { fromAddress: ADDRESS, tipCount: 3, totalAmountRaw: "50000000" },
    {
      fromAddress: "GBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB",
      tipCount: 2,
      totalAmountRaw: "40000000",
    },
    {
      fromAddress: "GCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC",
      tipCount: 1,
      totalAmountRaw: "30000000",
    },
    {
      fromAddress: "GDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD",
      tipCount: 1,
      totalAmountRaw: "20000000",
    },
  ];

  it("exposes each row's rank as text and hides the medal from assistive technology", async () => {
    topSupporters.mockResolvedValue({ supporters });
    render(<Leaderboard jwt="jwt" />);

    expect(await screen.findByText("Rank 1")).toBeInTheDocument();
    expect(screen.getByText("Rank 2")).toBeInTheDocument();
    expect(screen.getByText("Rank 3")).toBeInTheDocument();
    expect(screen.getByText("Rank 4")).toBeInTheDocument();

    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(4);
    rows.forEach((row, i) => {
      expect(row).toHaveTextContent(`Rank ${i + 1}`);
    });

    for (const medal of ["🥇", "🥈", "🥉"]) {
      expect(screen.getByText(medal)).toHaveAttribute("aria-hidden", "true");
    }
    expect(screen.queryByLabelText("Rank 1")).not.toBeInTheDocument();
  });
});
