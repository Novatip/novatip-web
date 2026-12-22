import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import HistoryPage from "./page";

const recent = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api", () => ({
  analyticsApi: { recent },
  RECENT_TIPS_MAX_LIMIT: 100,
}));

vi.mock("@/contexts/WalletContext", () => ({
  useWallet: () => ({ jwt: "jwt" }),
}));

vi.mock("@/lib/explorer", () => ({
  getExplorerUrl: () => null,
  getTxExplorerUrl: (hash: string) => `https://explorer.test/tx/${hash}`,
}));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("HistoryPage – transaction link", () => {
  it("links each row to its transaction", async () => {
    recent.mockResolvedValue({
      tips: [
        {
          id: "tip-1",
          fromAddress: "GABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890ABCDEFGHIJKLMNOPQR",
          amount: "50000000",
          message: "",
          ledgerAt: "2024-01-01T00:00:00Z",
          txHash: "abc123",
        },
      ],
    });
    render(<HistoryPage />);

    expect(await screen.findByRole("link", { name: "View transaction" })).toHaveAttribute(
      "href",
      "https://explorer.test/tx/abc123",
    );
  });
});
