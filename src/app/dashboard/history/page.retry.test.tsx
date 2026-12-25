import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import HistoryPage from "./page";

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

describe("HistoryPage – failed first load", () => {
  it("offers Retry and loads the first page", async () => {
    recent.mockRejectedValueOnce(new Error("Network timeout")).mockResolvedValueOnce({
      tips: [
        {
          id: "tip-1",
          fromAddress: "GABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890ABCDEFGHIJKLMNOPQR",
          amount: "50000000",
          message: "great work",
          ledgerAt: "2024-01-01T00:00:00Z",
        },
      ],
    });
    render(<HistoryPage />);

    await userEvent.click(await screen.findByRole("button", { name: /retry/i }));

    expect(await screen.findByText("great work")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(recent).toHaveBeenCalledTimes(2);
    expect(recent.mock.calls[1]![3]).toBeNull();
  });
});
