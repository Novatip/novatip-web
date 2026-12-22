import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, act } from "@testing-library/react";

const recent = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api", () => {
  class ApiError extends Error {
    constructor(
      public status: number,
      public code: string,
      message: string,
    ) {
      super(message);
    }
  }
  return { ApiError, analyticsApi: { recent } };
});

import { RecentTips, NORMAL_INTERVAL } from "./RecentTips";

function tip(id: string) {
  return {
    id,
    fromAddress: "GABC1234",
    amount: "20000000",
    message: "",
    ledgerAt: "2026-12-01T00:00:00Z",
  };
}

async function poll() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(NORMAL_INTERVAL);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe("RecentTips – arrival announcements", () => {
  it("stays silent on the first load and announces two arrivals in a row differently", async () => {
    recent
      .mockResolvedValueOnce({ tips: [tip("t1")] })
      .mockResolvedValueOnce({ tips: [tip("t2"), tip("t1")] })
      .mockResolvedValueOnce({ tips: [tip("t3"), tip("t2"), tip("t1")] });

    render(<RecentTips jwt="jwt" />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    const status = screen.getByRole("status");
    expect(status).toBeEmptyDOMElement();

    await poll();
    expect(status).toHaveTextContent("1 new tip received (1 this session)");

    await poll();
    expect(status).toHaveTextContent("1 new tip received (2 this session)");
  });
});
