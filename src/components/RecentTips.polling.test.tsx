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

describe("RecentTips – polling", () => {
  it("shows the skeleton first, then keeps the rows during later polls", async () => {
    mockRecent.mockResolvedValueOnce({ tips: [tip] }).mockReturnValue(new Promise(() => {}));
    const { container } = render(<RecentTips jwt="jwt" />);
    expect(container.querySelector(".animate-pulse")).not.toBeNull();

    await advance(0);
    expect(screen.getByText(/great work/)).toBeInTheDocument();

    await advance(15_000);
    expect(mockRecent).toHaveBeenCalledTimes(2);
    expect(screen.getByText(/great work/)).toBeInTheDocument();
    expect(container.querySelector(".animate-pulse")).toBeNull();
  });
});
