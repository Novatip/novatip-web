import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, act } from "@testing-library/react";
import { RecentTips } from "./RecentTips";
import { tipEvents } from "@/lib/tipEvents";

const mockRecent = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  analyticsApi: { recent: mockRecent },
}));

const tip = {
  id: "t1",
  fromAddress: "GABC1234",
  amount: "20000000",
  message: "great work",
  ledgerAt: "2024-01-01T00:00:00Z",
};

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  mockRecent.mockReset();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("RecentTips – unconfirmed tips", () => {
  it("keeps an expired tip as unconfirmed until it is indexed", async () => {
    mockRecent.mockResolvedValue({ tips: [] });
    render(<RecentTips jwt="jwt" />);
    await advance(0);

    act(() => {
      tipEvents.emit({ fromAddress: tip.fromAddress, amount: "2", message: tip.message, slug: "s" });
    });
    await advance(90_000);
    expect(screen.queryAllByText(/unconfirmed/i).length).toBeGreaterThan(0);

    mockRecent.mockResolvedValue({ tips: [tip] });
    await advance(15_000);
    expect(screen.queryAllByText(/unconfirmed/i)).toHaveLength(0);
    expect(screen.getByText(/great work/)).toBeInTheDocument();
  });
});
