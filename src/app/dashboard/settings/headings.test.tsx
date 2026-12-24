import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import type { ImgHTMLAttributes } from "react";
import SettingsPage from "./page";
import { CreatorContext, type CreatorContextValue } from "@/contexts/CreatorContext";
import type { CreatorProfile } from "@/lib/api";

vi.mock("next/image", () => ({
  default: (props: ImgHTMLAttributes<HTMLImageElement>) => <img {...props} alt={props.alt ?? ""} />,
}));

vi.mock("@/contexts/WalletContext", () => ({
  useWallet: () => ({
    publicKey: "GOWNER123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890ABC",
    jwt: "mock.jwt.token",
    isConnected: true,
    isConnecting: false,
    isSigningIn: false,
    error: null,
    connect: vi.fn(),
    retrySignIn: vi.fn(),
    disconnect: vi.fn(),
  }),
}));

const mockNotificationsApi = vi.hoisted(() => ({
  getPreferences: vi.fn(),
  updatePreferences: vi.fn(),
}));

const mockCreatorApi = vi.hoisted(() => ({
  updateProfile: vi.fn(),
  checkSlug: vi.fn(),
  updateSlug: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  creatorApi: mockCreatorApi,
  notificationsApi: mockNotificationsApi,
}));

const MOCK_CREATOR: CreatorProfile = {
  id: "creator-123",
  slug: "testcreator",
  jarId: "@testcreator",
  displayName: "Test Creator",
  bio: "This is a bio",
  avatarUrl: null,
  email: null,
  splits: [],
  createdAt: "2024-01-01T00:00:00Z",
};

function renderPage(overrides: Partial<CreatorContextValue> = {}) {
  const value: CreatorContextValue = {
    creator: MOCK_CREATOR,
    loading: false,
    error: null,
    refresh: vi.fn(),
    setCreator: vi.fn(),
    ...overrides,
  };
  return render(
    <CreatorContext.Provider value={value}>
      <SettingsPage />
    </CreatorContext.Provider>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("SettingsPage – heading levels", () => {
  it("renders every settings card title as an h2 under the h1", async () => {
    mockNotificationsApi.getPreferences.mockResolvedValue({
      preferences: { emailEnabled: true, webhookEnabled: true },
    });

    renderPage();

    await screen.findByText("Notification preferences");

    expect(screen.getByRole("heading", { level: 1, name: "Settings" })).toBeInTheDocument();
    ["Public profile", "Notification preferences", "Your link", "Rename your slug"].forEach(
      (name) => {
        expect(screen.getByRole("heading", { level: 2, name })).toBeInTheDocument();
      },
    );
    expect(screen.queryAllByRole("heading", { level: 3 })).toHaveLength(0);
  });

  it("renders the loading skeleton title as an h2", () => {
    renderPage({ creator: null, loading: true });

    expect(screen.getByRole("heading", { level: 2, name: "Public profile" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Your link" })).toBeInTheDocument();
    expect(screen.queryAllByRole("heading", { level: 3 })).toHaveLength(0);
  });
});
