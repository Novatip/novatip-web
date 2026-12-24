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

describe("CopyAddressButton – labels", () => {
  const ADDRESS = "G" + "A".repeat(55);

  it("includes the full address in the idle label", () => {
    render(<CopyAddressButton address={ADDRESS} />);

    const button = screen.getByRole("button", { name: `Copy full address ${ADDRESS}` });
    expect(button).toHaveTextContent("📋");
  });

  it("shows the copied label after a successful copy", async () => {
    const copySpy = vi.spyOn(clipboard, "copyText").mockResolvedValue(true);
    render(<CopyAddressButton address={ADDRESS} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: `Copy full address ${ADDRESS}` }));
    });

    expect(copySpy).toHaveBeenCalledWith(ADDRESS);
    const button = screen.getByRole("button", { name: "Full address copied" });
    expect(button).toHaveTextContent("✓");
  });

  it("shows the failed label when the copy is rejected", async () => {
    vi.spyOn(clipboard, "copyText").mockResolvedValue(false);
    render(<CopyAddressButton address={ADDRESS} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: `Copy full address ${ADDRESS}` }));
    });

    const button = screen.getByRole("button", { name: "Couldn't copy address — try again" });
    expect(button).toHaveTextContent("✕");
  });
});
