/**
 * src/app/[slug]/page.test.tsx
 *
 * Tests for the public tip page (/@alice).
 *
 * The page is an async server component, so it is awaited and its result
 * rendered. Everything that talks to the backend or the wallet is mocked; what
 * is under test is the page's own composition.
 *
 * Covers:
 *   - The project-links footer is rendered after the main content
 *   - generateMetadata sets the canonical URL in the /alice form for both
 *     /alice and /@alice, and uses the same URL for the Open Graph URL
 */

import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import TipPage, { generateMetadata } from "./page";
import { resolverApi } from "@/lib/api";
import { getQrPngUrl } from "@/lib/tipUrl";

// The client build of React that vitest resolves has no cache(); a pass-through
// is enough because the page only uses it to dedupe one request.
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  cache: <T,>(fn: T) => fn,
}));

vi.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {
    constructor(public readonly status: number) {
      super("api error");
    }
  },
  resolverApi: {
    resolve: vi.fn().mockResolvedValue({
      creator: {
        jarId: "jar-1",
        displayName: "Alice",
        bio: null,
        avatarUrl: null,
        splits: [{ to: "GABC", bps: 10_000 }],
      },
      tipUrl: "https://novatip.example/@alice",
      qrPngUrl: "https://novatip.example/qr/alice.png",
      recentTips: [],
    }),
  },
}));

vi.mock("@/components/Header", () => ({ Header: () => <header /> }));
vi.mock("@/components/TipForm", () => ({
  TipForm: ({ initialAmount }: { initialAmount?: string }) => (
    <div data-testid="tip-form">{initialAmount ?? "none"}</div>
  ),
}));
vi.mock("@/components/QRDownload", () => ({
  QRDownload: ({ pngUrl }: { pngUrl: string }) => <div data-testid="qr-download">{pngUrl}</div>,
}));
vi.mock("@/components/SplitBreakdown", () => ({ SplitBreakdown: () => <div /> }));
vi.mock("@/components/PublicSupportersFeed", () => ({
  PublicSupportersFeed: ({ tips }: { tips: unknown[] }) => (
    <div data-testid="supporters-feed">{tips.length}</div>
  ),
}));
vi.mock("@/components/Avatar", () => ({ Avatar: () => <div /> }));

afterEach(cleanup);

describe("TipPage (/[slug])", () => {
  it("renders the project-links footer after the main content", async () => {
    render(await TipPage({ params: Promise.resolve({ slug: "alice" }) }));

    const main = screen.getByRole("main");
    const footer = screen.getByRole("contentinfo");
    expect(main.compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("link", { name: /^Docs/ })).toHaveAttribute(
      "href",
      "https://novatip-docs.pages.dev",
    );
    expect(screen.getByRole("link", { name: /^Security policy/ })).toHaveAttribute(
      "href",
      "https://github.com/Novatip/novatip-docs/blob/main/SECURITY.md",
    );
  });

  it("renders an empty feed when the resolve response has no recentTips", async () => {
    vi.mocked(resolverApi.resolve).mockResolvedValueOnce({
      creator: {
        jarId: "jar-1",
        displayName: "Alice",
        bio: null,
        avatarUrl: null,
        splits: [{ to: "GABC", bps: 10_000 }],
      },
      tipUrl: "https://novatip.example/@alice",
      qrSvgUrl: "https://novatip.example/qr/alice.svg",
      qrPngUrl: "https://novatip.example/qr/alice.png",
    } as Awaited<ReturnType<typeof resolverApi.resolve>>);

    render(await TipPage({ params: Promise.resolve({ slug: "alice" }) }));

    expect(screen.getByTestId("supporters-feed")).toHaveTextContent("0");
  });

  it("passes QRDownload a URL built from the API origin, not the resolve response", async () => {
    render(await TipPage({ params: Promise.resolve({ slug: "alice" }) }));

    expect(screen.getByTestId("qr-download")).toHaveTextContent(getQrPngUrl("alice"));
  });
});

describe("TipPage amount link parameter", () => {
  const renderWithAmount = async (amount: string) =>
    render(
      await TipPage({
        params: Promise.resolve({ slug: "alice" }),
        searchParams: Promise.resolve({ amount }),
      }),
    );

  it("pre-fills a preset amount", async () => {
    await renderWithAmount("5");
    expect(screen.getByTestId("tip-form")).toHaveTextContent("5");
  });

  it("pre-fills a custom amount", async () => {
    await renderWithAmount("7.25");
    expect(screen.getByTestId("tip-form")).toHaveTextContent("7.25");
  });

  it.each(["abc", "-5", "0", "1e3", "100000"])("ignores the invalid amount %s", async (amount) => {
    await renderWithAmount(amount);
    expect(screen.getByTestId("tip-form")).toHaveTextContent("none");
  });
});

describe("generateMetadata (/[slug])", () => {
  const canonical = () => `${window.location.origin}/alice`;

  it("sets the canonical URL in the /alice form for /alice", async () => {
    const metadata = await generateMetadata({ params: Promise.resolve({ slug: "alice" }) });

    expect(metadata.alternates?.canonical).toBe(canonical());
  });

  it("sets the same canonical URL for /@alice", async () => {
    const plain = await generateMetadata({ params: Promise.resolve({ slug: "alice" }) });
    const at = await generateMetadata({ params: Promise.resolve({ slug: "@alice" }) });
    const encodedAt = await generateMetadata({ params: Promise.resolve({ slug: "%40alice" }) });

    expect(at.alternates?.canonical).toBe(canonical());
    expect(encodedAt.alternates?.canonical).toBe(canonical());
    expect(at.alternates?.canonical).toBe(plain.alternates?.canonical);
  });

  it("uses the canonical URL for the Open Graph URL, whatever the backend's tipUrl", async () => {
    const metadata = await generateMetadata({ params: Promise.resolve({ slug: "@alice" }) });

    expect(metadata.openGraph?.url).toBe(canonical());
    expect(metadata.openGraph?.url).toBe(metadata.alternates?.canonical);
  });
});
