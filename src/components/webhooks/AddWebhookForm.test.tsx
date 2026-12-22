import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AddWebhookForm } from "./AddWebhookForm";

const create = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api", () => ({
  webhookApi: { create },
  getErrorMessage: (err: unknown, fallback = "Something went wrong.") =>
    err instanceof Error ? err.message : fallback,
}));

// The real validators are covered in their own tests; simple stand-ins keep
// this file about the form's behaviour.
vi.mock("@/lib/webhooks", () => ({
  isValidHttpsUrl: (value: string) => value.trim().startsWith("https://"),
  isPublicWebhookUrl: (value: string) => !/localhost|127\.|192\.168\.|10\./.test(value),
}));

const URL_LABEL = "Endpoint URL";

beforeEach(() => {
  create.mockReset();
});

describe("AddWebhookForm", () => {
  it("shows the invalid URL message after blur", async () => {
    const user = userEvent.setup();
    render(<AddWebhookForm jwt="jwt" onWebhookAdded={vi.fn()} />);

    await user.type(screen.getByLabelText(URL_LABEL), "http://example.com/hook");
    await user.tab();

    expect(screen.getByText("Must be a valid HTTPS URL")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add webhook" })).toBeDisabled();
  });

  it("shows the private address message after blur", async () => {
    const user = userEvent.setup();
    render(<AddWebhookForm jwt="jwt" onWebhookAdded={vi.fn()} />);

    await user.type(screen.getByLabelText(URL_LABEL), "https://localhost/hook");
    await user.tab();

    expect(screen.getByText("Cannot use private or local addresses")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add webhook" })).toBeDisabled();
    expect(create).not.toHaveBeenCalled();
  });

  it("calls onWebhookAdded and clears the field on success", async () => {
    const user = userEvent.setup();
    const onWebhookAdded = vi.fn();
    create.mockResolvedValue({
      webhook: { id: "wh_1", url: "https://example.com/hook", secret: "s3cret" },
    });
    render(<AddWebhookForm jwt="jwt" onWebhookAdded={onWebhookAdded} />);

    const input = screen.getByLabelText(URL_LABEL);
    await user.type(input, "https://example.com/hook");
    await user.click(screen.getByRole("button", { name: "Add webhook" }));

    await waitFor(() =>
      expect(onWebhookAdded).toHaveBeenCalledWith({
        id: "wh_1",
        url: "https://example.com/hook",
        secret: "s3cret",
      }),
    );
    expect(create).toHaveBeenCalledWith("jwt", "https://example.com/hook");
    expect(input).toHaveValue("");
  });

  it("shows the error when create is rejected", async () => {
    const user = userEvent.setup();
    const onWebhookAdded = vi.fn();
    create.mockRejectedValue(new Error("Webhook limit reached"));
    render(<AddWebhookForm jwt="jwt" onWebhookAdded={onWebhookAdded} />);

    await user.type(screen.getByLabelText(URL_LABEL), "https://example.com/hook");
    await user.click(screen.getByRole("button", { name: "Add webhook" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Webhook limit reached");
    expect(onWebhookAdded).not.toHaveBeenCalled();
  });
});
