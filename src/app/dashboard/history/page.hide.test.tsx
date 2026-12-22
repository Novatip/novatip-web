import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import HistoryPage from "./page";

const recent = vi.hoisted(() => vi.fn());
const setMessageHidden = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api", () => ({
  analyticsApi: { recent },
  creatorApi: { setMessageHidden },
  RECENT_TIPS_MAX_LIMIT: 100,
}));

vi.mock("@/contexts/WalletContext", () => ({
  useWallet: () => ({ jwt: "jwt" }),
}));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const tip = {
  id: "tip-1",
  fromAddress: "GABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890ABCDEFGHIJKLMNOPQR",
  amount: "50000000",
  message: "great work",
  ledgerAt: "2024-01-01T00:00:00Z",
};

describe("HistoryPage – hiding a message", () => {
  it("hides and unhides", async () => {
    recent.mockResolvedValue({ tips: [tip] });
    setMessageHidden.mockResolvedValue({});
    render(<HistoryPage />);

    await userEvent.click(await screen.findByRole("button", { name: "Hide" }));
    expect(setMessageHidden).toHaveBeenLastCalledWith("jwt", "tip-1", true);

    await userEvent.click(await screen.findByRole("button", { name: "Unhide" }));
    expect(setMessageHidden).toHaveBeenLastCalledWith("jwt", "tip-1", false);
    expect(await screen.findByRole("button", { name: "Hide" })).toBeInTheDocument();
  });

  it("restores the old state and says so when the request fails", async () => {
    recent.mockResolvedValue({ tips: [tip] });
    setMessageHidden.mockRejectedValue(new Error("nope"));
    render(<HistoryPage />);

    await userEvent.click(await screen.findByRole("button", { name: "Hide" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/hide the message/);
    expect(screen.getByRole("button", { name: "Hide" })).toBeInTheDocument();
  });
});
