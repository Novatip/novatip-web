import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, act } from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  checkSlug: vi.fn(),
  updateSlug: vi.fn(),
}));

vi.mock("@/lib/api", () => {
  class ApiError extends Error {
    constructor(
      public status: number,
      public code: string,
      message: string,
    ) {
      super(message);
    }
  }
  return {
    ApiError,
    creatorApi: { checkSlug: mocks.checkSlug, updateSlug: mocks.updateSlug },
  };
});

import type { CreatorProfile } from "@/lib/api";
import { SlugRenameCard } from "./SlugRenameCard";

const CREATOR = { slug: "ada" } as CreatorProfile;

async function typeSlug(value: string) {
  fireEvent.change(screen.getByLabelText("New slug"), { target: { value } });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(600);
  });
}

async function rename(slug: string) {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: `Rename to @${slug}` }));
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  mocks.checkSlug.mockResolvedValue({ available: true });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("SlugRenameCard – rename error", () => {
  it("clears the error when the slug is edited and still shows a new failure", async () => {
    mocks.updateSlug.mockRejectedValue(new Error("Slug is reserved"));
    render(<SlugRenameCard jwt="jwt" creator={CREATOR} onUpdate={vi.fn()} />);

    await typeSlug("grace");
    fireEvent.click(screen.getByRole("checkbox"));
    await rename("grace");

    expect(screen.getByRole("alert")).toHaveTextContent("Slug is reserved");

    await typeSlug("graceh");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    mocks.updateSlug.mockRejectedValue(new Error("Network down"));
    await rename("graceh");
    expect(screen.getByRole("alert")).toHaveTextContent("Network down");
  });
});
