import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { RecentTips } from "./RecentTips";

const mockRecent = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  analyticsApi: { recent: mockRecent },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("RecentTips – empty state", () => {
  it("shows only the error when the load fails", async () => {
    mockRecent.mockRejectedValue(new Error("Network timeout"));
    render(<RecentTips jwt="jwt" />);

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText(/No tips yet/)).not.toBeInTheDocument();
  });

  it("shows the message for an empty result", async () => {
    mockRecent.mockResolvedValue({ tips: [] });
    render(<RecentTips jwt="jwt" />);

    expect(await screen.findByText(/No tips yet/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
