import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { DashboardNav } from "./DashboardNav";
import { NAV_ITEMS } from "./nav";

const mockNavigation = vi.hoisted(() => ({ pathname: "/dashboard/history" }));

vi.mock("next/navigation", () => ({
  usePathname: () => mockNavigation.pathname,
}));

const LAYOUTS = ["bar", "sidebar"] as const;

describe.each(LAYOUTS)("DashboardNav (%s layout)", (layout) => {
  it("lists every nav item", () => {
    render(<DashboardNav layout={layout} />);

    const nav = screen.getByRole("navigation", { name: "Dashboard navigation" });
    const links = within(nav).getAllByRole("link");

    expect(links).toHaveLength(NAV_ITEMS.length);
    NAV_ITEMS.forEach((item, index) => {
      expect(links[index]).toHaveAccessibleName(item.label);
      expect(links[index]).toHaveAttribute("href", item.href);
    });
  });

  it("marks only the current page with aria-current", () => {
    mockNavigation.pathname = "/dashboard/history";
    render(<DashboardNav layout={layout} />);

    const current = screen
      .getAllByRole("link")
      .filter((link) => link.getAttribute("aria-current") === "page");

    expect(current).toHaveLength(1);
    expect(current[0]).toHaveAttribute("href", "/dashboard/history");
  });

  it("hides the icons from screen readers", () => {
    const { container } = render(<DashboardNav layout={layout} />);

    const icons = container.querySelectorAll('span[aria-hidden="true"]');

    expect(icons).toHaveLength(NAV_ITEMS.length);
    NAV_ITEMS.forEach((item, index) => {
      expect(icons[index]).toHaveTextContent(item.icon);
    });
  });
});
