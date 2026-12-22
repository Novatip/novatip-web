import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SplitsStep } from "./SplitsStep";

const PUBLIC_KEY = "G" + "A".repeat(55);
const COLLABORATOR = "G" + "B".repeat(55);

const calls = vi.hoisted(() => [] as string[]);
const syncJarToChain = vi.hoisted(() => vi.fn());
const updateSplits = vi.hoisted(() => vi.fn());

vi.mock("@/lib/jar", () => ({
  jarIdForSlug: (slug: string) => `@${slug}`,
  syncJarToChain,
}));

vi.mock("@/lib/api", () => ({
  creatorApi: { updateSplits },
}));

vi.mock("@/contexts/WalletContext", () => ({
  useWallet: () => ({ jwt: "jwt", publicKey: PUBLIC_KEY }),
}));

// SplitsManager has its own tests; this stub just lets the test trigger onSave.
vi.mock("@/components/SplitsManager", () => ({
  SplitsManager: ({
    onSave,
    onSavingChange,
  }: {
    onSave: (splits: unknown[]) => Promise<unknown>;
    onSavingChange?: (saving: boolean) => void;
  }) => (
    <button
      type="button"
      onClick={() => {
        onSavingChange?.(true);
        onSave([
          { to: PUBLIC_KEY, bps: 7000 },
          { to: COLLABORATOR, bps: 3000 },
        ])
          .catch(() => undefined)
          .finally(() => onSavingChange?.(false));
      }}
    >
      Save splits
    </button>
  ),
}));

beforeEach(() => {
  calls.length = 0;
  syncJarToChain.mockReset();
  updateSplits.mockReset();
  syncJarToChain.mockImplementation(async () => {
    calls.push("chain");
    return "created";
  });
  updateSplits.mockImplementation(async () => {
    calls.push("backend");
  });
});

describe("SplitsStep", () => {
  it("writes the chain first, then the backend, then moves on", async () => {
    const user = userEvent.setup();
    const onNext = vi.fn();
    render(<SplitsStep slug="ada" onNext={onNext} />);

    await user.click(screen.getByRole("button", { name: "Save splits" }));

    await waitFor(() => expect(onNext).toHaveBeenCalledTimes(1));
    expect(calls).toEqual(["chain", "backend"]);
    expect(syncJarToChain).toHaveBeenCalledWith({
      owner: PUBLIC_KEY,
      jarId: "@ada",
      splits: [
        { to: PUBLIC_KEY, bps: 7000 },
        { to: COLLABORATOR, bps: 3000 },
      ],
    });
  });

  it("does not call the backend when the chain write fails", async () => {
    const user = userEvent.setup();
    const onNext = vi.fn();
    syncJarToChain.mockRejectedValue(new Error("User rejected the signature"));
    render(<SplitsStep slug="ada" onNext={onNext} />);

    await user.click(screen.getByRole("button", { name: "Save splits" }));

    await waitFor(() => expect(syncJarToChain).toHaveBeenCalledTimes(1));
    expect(updateSplits).not.toHaveBeenCalled();
    expect(onNext).not.toHaveBeenCalled();
  });

  it("sends a single row of 10000 for Just me", async () => {
    const user = userEvent.setup();
    const onNext = vi.fn();
    render(<SplitsStep slug="ada" onNext={onNext} />);

    await user.click(screen.getByRole("button", { name: "Just me — 100%" }));

    await waitFor(() => expect(onNext).toHaveBeenCalledTimes(1));
    const justMe = [{ to: PUBLIC_KEY, bps: 10000 }];
    expect(syncJarToChain).toHaveBeenCalledWith({
      owner: PUBLIC_KEY,
      jarId: "@ada",
      splits: justMe,
    });
    expect(updateSplits).toHaveBeenCalledWith("jwt", justMe);
    expect(calls).toEqual(["chain", "backend"]);
  });

  it("shows the error and skips the backend when Just me fails on-chain", async () => {
    const user = userEvent.setup();
    syncJarToChain.mockRejectedValue(new Error("Simulation failed"));
    render(<SplitsStep slug="ada" onNext={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Just me — 100%" }));

    expect(await screen.findByText("Simulation failed")).toBeInTheDocument();
    expect(updateSplits).not.toHaveBeenCalled();
  });

  it("disables Just me while a splits save is in flight and re-enables it after a failure", async () => {
    const user = userEvent.setup();
    let rejectChain!: (err: Error) => void;
    syncJarToChain.mockImplementation(
      () =>
        new Promise((_, reject) => {
          rejectChain = reject;
        }),
    );
    render(<SplitsStep slug="ada" onNext={vi.fn()} />);

    const justMe = screen.getByRole("button", { name: "Just me — 100%" });
    expect(justMe).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Save splits" }));
    await waitFor(() => expect(justMe).toBeDisabled());

    rejectChain(new Error("User rejected the signature"));
    await waitFor(() => expect(justMe).toBeEnabled());
  });
});
