import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { WebhookRow } from "./WebhookRow";

const deliveries = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  webhookApi: { deliveries },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

async function openDeliveries(response: string) {
  deliveries.mockResolvedValue({
    deliveries: [
      {
        id: "d1",
        success: false,
        response,
        statusCode: 500,
        attemptedAt: "2026-01-01T00:00:00Z",
      },
    ],
  });
  const view = render(
    <WebhookRow
      webhook={{ id: "w1", url: "https://example.com/hook", enabled: true }}
      jwt="jwt"
      onRemove={vi.fn()}
      onRotate={vi.fn()}
      onToggle={vi.fn()}
      disabled={false}
    />,
  );
  await userEvent.click(screen.getByRole("button", { name: "Show deliveries" }));
  return view;
}

describe("WebhookRow – failed delivery response", () => {
  it("shows the response as plain text", async () => {
    const { container } = await openDeliveries("<b>boom</b>");

    expect(await screen.findByText("<b>boom</b>")).toBeInTheDocument();
    expect(container.querySelector("b")).toBeNull();
  });

  it("truncates a long response", async () => {
    await openDeliveries("x".repeat(500));

    expect(await screen.findByText(`${"x".repeat(200)}…`)).toBeInTheDocument();
  });
});
