import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import SplitsPage from "./page";

vi.mock("@/contexts/WalletContext", () => ({
  useWallet: () => ({ jwt: "mock.jwt.token", publicKey: "GABC" }),
}));

vi.mock("@/contexts/CreatorContext", () => ({
  useCreator: () => ({
    creator: null,
    loading: false,
    error: "Could not load your profile",
    refresh: vi.fn(),
    setCreator: vi.fn(),
  }),
}));

afterEach(cleanup);

describe("SplitsPage – failed load", () => {
  it("shows the error and retry, not the editor", () => {
    render(<SplitsPage />);

    expect(screen.getByText("Could not load your profile")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /retry|try again/i })).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /save collaborator splits/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });
});
