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

function expectLandmarkAndHeading(container: HTMLElement) {
  expect(container.querySelector("main#main-content")).not.toBeNull();
  expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
}

describe("DashboardLayout – landmarks before sign-in", () => {
  it("has a main landmark and h1 on the connect screen", () => {
    const { container } = renderLayout();
    expectLandmarkAndHeading(container);
  });

  it("has a main landmark and h1 on the sign-in screen", () => {
    mockWallet.isConnected = true;
    mockWallet.publicKey = PUBLIC_KEY;
    const { container } = renderLayout();
    expectLandmarkAndHeading(container);
  });
});
