/**
 * src/contexts/CreatorContext.test.tsx
 *
 * Tests for useCreator and CreatorContext.
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, cleanup } from "@testing-library/react";
import type { ReactNode } from "react";
import { CreatorContext, useCreator, type CreatorContextValue } from "./CreatorContext";

afterEach(() => {
  cleanup();
});

const value: CreatorContextValue = {
  creator: {
    id: "c1",
    slug: "alice",
    displayName: "Alice",
    bio: null,
    avatarUrl: null,
    email: null,
    jarId: "jar-1",
    splits: [],
    createdAt: "2026-01-01T00:00:00Z",
  },
  loading: false,
  error: null,
  refresh: vi.fn(),
  setCreator: vi.fn(),
};

describe("useCreator", () => {
  it("throws its message outside a provider", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => renderHook(() => useCreator())).toThrow(
      "useCreator must be used within the dashboard layout",
    );
    spy.mockRestore();
  });

  it("returns the provided value inside a provider", () => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <CreatorContext.Provider value={value}>{children}</CreatorContext.Provider>
    );
    const { result } = renderHook(() => useCreator(), { wrapper });
    expect(result.current).toBe(value);
    expect(result.current.creator?.slug).toBe("alice");
  });
});
