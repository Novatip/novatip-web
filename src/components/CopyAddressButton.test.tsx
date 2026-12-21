import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, act, fireEvent } from "@testing-library/react";
import { CopyAddressButton } from "./CopyAddressButton";
import * as clipboard from "@/lib/clipboard";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("CopyAddressButton – failed copy", () => {
  it("returns to idle after a short delay", async () => {
    vi.useFakeTimers();
    vi.spyOn(clipboard, "copyText").mockResolvedValue(false);
    render(<CopyAddressButton address="GABC" />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy full address GABC" }));
    });
    expect(screen.getByRole("button", { name: /couldn't copy/i })).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole("button", { name: "Copy full address GABC" })).toBeInTheDocument();
  });
});
