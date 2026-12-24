/**
 * src/components/webhooks/WebhookRow.test.tsx
 *
 * Tests for the three outcomes of a webhook test ping.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { webhookApi } from "@/lib/api";
import { WebhookRow } from "./WebhookRow";

const pingMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api", () => ({
  webhookApi: {
    ping: pingMock,
    deliveries: vi.fn(),
    update: vi.fn(),
  },
  getErrorMessage: (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback),
}));

const URL_ = "https://example.com/hook";

function renderRow() {
  return render(
    <ul>
      <WebhookRow
        webhook={{ id: "wh1", url: URL_, enabled: true }}
        jwt="jwt"
        onRemove={vi.fn()}
        onRotate={vi.fn()}
        onToggle={vi.fn()}
        disabled={false}
      />
    </ul>,
  );
}

async function clickTest() {
  await userEvent.click(screen.getByRole("button", { name: `Test webhook ${URL_}` }));
}

beforeEach(() => {
  pingMock.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("WebhookRow test ping", () => {
  it("shows the status code after a successful ping", async () => {
    pingMock.mockResolvedValue({ delivery: { success: true, statusCode: 204, response: null } });
    renderRow();

    await clickTest();

    expect(await screen.findByText("Success (204)")).toBeInTheDocument();
    expect(pingMock).toHaveBeenCalledWith("jwt", "wh1");
  });

  it("shows the receiver's response after a failed delivery", async () => {
    pingMock.mockResolvedValue({
      delivery: { success: false, statusCode: 500, response: "Internal Server Error" },
    });
    renderRow();

    await clickTest();

    expect(await screen.findByText("Internal Server Error")).toBeInTheDocument();
  });

  it("shows the error when the request is rejected", async () => {
    pingMock.mockRejectedValue(new Error("Network down"));
    renderRow();

    await clickTest();

    await waitFor(() => expect(screen.getByText("Network down")).toBeInTheDocument());
  });
});

describe("WebhookRow layout", () => {
  it("turns the arrow when the deliveries are expanded", async () => {
    vi.mocked(webhookApi.deliveries).mockResolvedValue({ deliveries: [] } as never);
    renderRow();

    const toggle = screen.getByRole("button", { name: "Show deliveries" });
    const arrow = toggle.querySelector("span");
    expect(arrow?.className).toContain("inline-block");
    expect(arrow?.className).not.toContain("rotate-90");

    await userEvent.click(toggle);

    const expanded = await screen.findByRole("button", { name: "Hide deliveries" });
    const turned = expanded.querySelector("span");
    expect(turned?.className).toContain("inline-block");
    expect(turned?.className).toContain("rotate-90");
  });

  it("lets the controls wrap below the URL on narrow screens", () => {
    renderRow();

    const rotate = screen.getByRole("button", { name: `Rotate secret for ${URL_}` });
    expect(rotate.parentElement?.className).toContain("flex-wrap");
    expect(rotate.parentElement?.className).toContain("sm:contents");
    expect(screen.getByText(URL_).className).toContain("break-all");
  });
});
