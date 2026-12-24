/**
 * src/app/[slug]/opengraph-image.test.tsx
 *
 * Tests for the creator share image. ImageResponse is mocked so the element
 * tree handed to it can be inspected.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import type { ReactNode } from "react";

const resolveMock = vi.hoisted(() => vi.fn());

vi.mock("next/og", () => ({
  ImageResponse: class ImageResponse {
    element: ReactNode;
    constructor(element: ReactNode) {
      this.element = element;
    }
  },
}));

vi.mock("@/lib/api", () => ({
  resolverApi: { resolve: resolveMock },
}));

vi.mock("@/lib/config", () => ({
  config: { siteUrl: "https://novatip.test" },
}));

import OgImage from "./opengraph-image";

/** Collect every string and number child of an element tree, in order. */
function collectText(node: unknown): string[] {
  if (node === null || node === undefined || typeof node === "boolean") return [];
  if (typeof node === "string" || typeof node === "number") return [String(node)];
  if (Array.isArray(node)) return node.flatMap(collectText);
  const props = (node as { props?: { children?: unknown } }).props;
  return collectText(props?.children);
}

async function render(slug: string): Promise<string[]> {
  const response = (await OgImage({ params: Promise.resolve({ slug }) })) as unknown as {
    element: ReactNode;
  };
  return collectText(response.element);
}

beforeEach(() => {
  resolveMock.mockReset();
});

describe("creator share image", () => {
  it("shows the creator's name and slug", async () => {
    resolveMock.mockResolvedValue({
      creator: { displayName: "Alice Example", bio: "Writes things." },
    });

    const text = await render("alice");

    expect(resolveMock).toHaveBeenCalledWith("alice");
    expect(text).toContain("Alice Example");
    expect(text).toContain("@alice");
    expect(text).toContain("Writes things.");
  });

  it("falls back to the handle when the resolve fails", async () => {
    resolveMock.mockRejectedValue(new Error("not found"));

    const text = await render("bob");

    expect(text.filter((t) => t === "@bob")).toHaveLength(2);
    expect(text).toContain("Send a USDC tip in seconds on Stellar.");
  });

  it("truncates a long bio", async () => {
    const bio = "x".repeat(300);
    resolveMock.mockResolvedValue({ creator: { displayName: "Carol", bio } });

    const text = await render("carol");
    const shown = text.find((t) => t.startsWith("xxx"));

    expect(shown).toBeDefined();
    expect(shown!.length).toBeLessThan(bio.length);
    expect(shown!.endsWith("...")).toBe(true);
  });
});
