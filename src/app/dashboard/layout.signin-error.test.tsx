import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import DashboardLayout from "./layout";

const mockWallet = vi.hoisted(() => ({
  publicKey: null as string | null,
  jwt: null as string | null,
  isConnected: false,
  isConnecting: false,
  isSigningIn: false,
  error: null as string | null,
  errorCode: null,
  connect: vi.fn(),
  retrySignIn: vi.fn(),
  disconnect: vi.fn(),
}));

vi.mock("@/contexts/WalletContext", () => ({ useWallet: () => mockWallet }));
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard" }));

const PUBLIC_KEY = "GABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890ABCDEFGHIJKLMNOPQR";

function renderLayout() {
  return render(
    <DashboardLayout>
      <div>content</div>
    </DashboardLayout>,
  );
}

afterEach(() => {
  cleanup();
  mockWallet.publicKey = null;
  mockWallet.isConnected = false;
  mockWallet.error = null;
});

describe("DashboardLayout – sign-in error", () => {
  it("shows the error once and keeps disconnect", () => {
    mockWallet.isConnected = true;
    mockWallet.publicKey = PUBLIC_KEY;
    mockWallet.error = "Signature rejected";
    renderLayout();

    expect(screen.getAllByText(/Signature rejected/)).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /sign in|sign-in/i })).toHaveLength(1);
    expect(screen.getByRole("button", { name: /disconnect wallet/i })).toBeInTheDocument();
  });
});
